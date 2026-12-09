"""Loopback-only Qwen3-ASR service for raw audio requests."""

from __future__ import annotations

import concurrent.futures
import hmac
import ipaddress
import json
import os
import re
import socket
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import BinaryIO


# Keep model loading offline even if the host has not configured Hugging Face's
# offline switches. The service always loads the already-present local folder.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_DATASETS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

LOOPBACK_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
MAX_AUDIO_BYTES = 25 * 1024 * 1024
MODEL_PATH = Path("/Volumes/HowSSD/Model/qwen3")
MODEL_ID = "Qwen3-ASR-0.6B"
INFERENCE_TIMEOUT_SECONDS = 300
REQUEST_READ_TIMEOUT_SECONDS = 30
READ_CHUNK_BYTES = 64 * 1024

MIME_EXTENSIONS = {
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/vnd.wave": ".wav",
    "audio/webm": ".webm",
}


class RequestBodyError(Exception):
    """The request body was incomplete or malformed."""


class RequestBodyTooLarge(Exception):
    """The request body exceeds the configured maximum."""


class RequestBodyTimeout(Exception):
    """The client did not finish sending the request body in time."""


def _safe_unlink(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        # Never log a temporary path or let cleanup details escape to callers.
        pass


def _cleanup_after_future(future: concurrent.futures.Future[object], path: Path) -> None:
    def cleanup(_completed: concurrent.futures.Future[object]) -> None:
        _safe_unlink(path)

    if future.done():
        cleanup(future)
    else:
        future.add_done_callback(cleanup)


def _matches_audio_container(path: Path, mime_type: str) -> bool:
    try:
        with path.open("rb") as audio_file:
            header = audio_file.read(12)
    except OSError:
        return False

    if mime_type == "audio/mpeg":
        return header.startswith(b"ID3") or (
            len(header) >= 2 and header[0] == 0xFF and header[1] & 0xE0 == 0xE0
        )
    if mime_type in {"audio/mp4", "audio/x-m4a"}:
        return len(header) >= 8 and header[4:8] == b"ftyp"
    if mime_type in {"audio/wav", "audio/x-wav", "audio/vnd.wave"}:
        return header[:4] in {b"RIFF", b"RIFX", b"RF64"} and header[8:12] == b"WAVE"
    if mime_type == "audio/webm":
        return header.startswith(b"\x1a\x45\xdf\xa3")
    return False


def _load_model() -> object:
    required_files = ("config.json", "model.safetensors", "preprocessor_config.json")
    if not MODEL_PATH.is_dir() or any(not (MODEL_PATH / name).is_file() for name in required_files):
        raise RuntimeError("local model files are unavailable")

    try:
        from qwen_asr import Qwen3ASRModel

        return Qwen3ASRModel.from_pretrained(
            str(MODEL_PATH),
            local_files_only=True,
            max_inference_batch_size=1,
            max_new_tokens=512,
        )
    except Exception as exc:
        raise RuntimeError("local model could not be loaded") from exc


def _transcribe_single(model: object, audio_path: Path) -> str:
    results = model.transcribe(audio=str(audio_path), language=None)  # type: ignore[attr-defined]
    if not results:
        raise RuntimeError("model returned no result")
    text = getattr(results[0], "text", None)
    if not isinstance(text, str):
        raise RuntimeError("model returned an invalid result")
    return text


def _transcribe(
    model: object,
    audio_path: Path,
    *,
    temp_dir: str | None = None,
) -> tuple[str, list[dict[str, object]] | None]:
    try:
        from diarization import diarize_and_transcribe

        segments = diarize_and_transcribe(
            audio_path,
            lambda slice_path: _transcribe_single(model, slice_path),
            temp_dir=temp_dir,
        )
        if segments:
            combined_text = " ".join(str(seg["text"]) for seg in segments).strip()
            if combined_text:
                return combined_text, segments
    except Exception:
        # Graceful fallback to whole-file transcription if diarization is unavailable
        # for this container/audio format.
        pass

    return _transcribe_single(model, audio_path), None


def _log_inference(outcome: str, started_at: float) -> None:
    """Record safe model metadata without request or transcript contents."""
    print(
        json.dumps(
            {
                "event": "qwen_inference",
                "outcome": outcome,
                "model": MODEL_ID,
                "duration_ms": max(0, int((time.monotonic() - started_at) * 1000)),
            },
            separators=(",", ":"),
        ),
        flush=True,
    )


class TranscriptionHandler(BaseHTTPRequestHandler):
    """HTTP handler configured with a model and a single service token."""

    server_version = "QwenASR/1"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    asr_model: object
    service_token: str
    inference_timeout_seconds = INFERENCE_TIMEOUT_SECONDS
    request_read_timeout_seconds = REQUEST_READ_TIMEOUT_SECONDS
    temp_dir: str | None = None
    inference_executor = concurrent.futures.ThreadPoolExecutor(
        max_workers=1, thread_name_prefix="qwen-asr"
    )

    def setup(self) -> None:
        super().setup()
        self.connection.settimeout(self.request_read_timeout_seconds)

    def log_message(self, _format: str, *_args: object) -> None:
        # Request logging is disabled so request data can never enter logs.
        return

    def _send_json(self, status: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            # The requester may have disconnected; don't log their request.
            pass

    def _authorized(self) -> bool:
        authorization = self.headers.get("Authorization", "")
        scheme, separator, supplied_token = authorization.partition(" ")
        if not separator or scheme.lower() != "bearer" or not supplied_token:
            return False
        return hmac.compare_digest(
            supplied_token.encode("utf-8"), self.service_token.encode("utf-8")
        )

    def _content_type(self) -> tuple[str, str] | None:
        values = self.headers.get_all("Content-Type", [])
        if len(values) != 1:
            return None
        mime_type = values[0].split(";", 1)[0].strip().lower()
        extension = MIME_EXTENSIONS.get(mime_type)
        if extension is None:
            return None
        return mime_type, extension

    def _content_length(self) -> int | None:
        values = self.headers.get_all("Content-Length", [])
        if len(values) != 1 or not re.fullmatch(r"[0-9]+", values[0].strip()):
            raise RequestBodyError
        length = int(values[0])
        if length < 0:
            raise RequestBodyError
        return length

    def _transfer_encoding(self) -> bool:
        encodings = self.headers.get_all("Transfer-Encoding", [])
        lengths = self.headers.get_all("Content-Length", [])
        if encodings and lengths:
            raise RequestBodyError
        if not encodings:
            return False
        if len(encodings) != 1 or encodings[0].strip().lower() != "chunked":
            raise RequestBodyError
        return True

    def _read_content_length(self, output: BinaryIO, length: int) -> int:
        remaining = length
        total = 0
        while remaining:
            try:
                chunk = self.rfile.read(min(READ_CHUNK_BYTES, remaining))
            except (TimeoutError, socket.timeout) as exc:
                raise RequestBodyTimeout from exc
            if not chunk:
                raise RequestBodyError
            output.write(chunk)
            total += len(chunk)
            remaining -= len(chunk)
        return total

    def _read_chunked(self, output: BinaryIO) -> int:
        total = 0
        trailer_bytes = 0
        while True:
            try:
                size_line = self.rfile.readline(8192)
            except (TimeoutError, socket.timeout) as exc:
                raise RequestBodyTimeout from exc
            if not size_line or len(size_line) >= 8192:
                raise RequestBodyError
            size_text = size_line.strip().split(b";", 1)[0]
            if not re.fullmatch(rb"[0-9A-Fa-f]+", size_text):
                raise RequestBodyError
            chunk_size = int(size_text, 16)
            if total + chunk_size > MAX_AUDIO_BYTES:
                raise RequestBodyTooLarge
            if chunk_size == 0:
                while True:
                    try:
                        trailer = self.rfile.readline(8192)
                    except (TimeoutError, socket.timeout) as exc:
                        raise RequestBodyTimeout from exc
                    trailer_bytes += len(trailer)
                    if not trailer or trailer_bytes > 64 * 1024:
                        raise RequestBodyError
                    if trailer in {b"\r\n", b"\n"}:
                        return total
                    if b":" not in trailer:
                        raise RequestBodyError

            remaining = chunk_size
            while remaining:
                try:
                    chunk = self.rfile.read(min(READ_CHUNK_BYTES, remaining))
                except (TimeoutError, socket.timeout) as exc:
                    raise RequestBodyTimeout from exc
                if not chunk:
                    raise RequestBodyError
                output.write(chunk)
                total += len(chunk)
                remaining -= len(chunk)
            try:
                terminator = self.rfile.read(2)
            except (TimeoutError, socket.timeout) as exc:
                raise RequestBodyTimeout from exc
            if terminator != b"\r\n":
                raise RequestBodyError

    def _write_request_body(self, output: BinaryIO) -> int:
        if self._transfer_encoding():
            return self._read_chunked(output)
        content_length = self._content_length()
        if content_length == 0:
            raise RequestBodyError
        if content_length > MAX_AUDIO_BYTES:
            raise RequestBodyTooLarge
        return self._read_content_length(output, content_length)

    def do_POST(self) -> None:  # noqa: N802 - required by BaseHTTPRequestHandler
        self.close_connection = True

        try:
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                self._send_json(403, {"error": "forbidden"})
                return
        except ValueError:
            self._send_json(403, {"error": "forbidden"})
            return

        if self.path != "/transcribe":
            self._send_json(404, {"error": "not found"})
            return
        if not self._authorized():
            self._send_json(401, {"error": "unauthorized"})
            return

        content_type = self._content_type()
        if content_type is None:
            self._send_json(415, {"error": "unsupported audio MIME type"})
            return
        mime_type, extension = content_type

        audio_path: Path | None = None
        inference_future: concurrent.futures.Future[tuple[str, list[dict[str, object]] | None]] | None = None
        try:
            fd, temp_path = tempfile.mkstemp(
                prefix="qwen-asr-", suffix=extension, dir=self.temp_dir
            )
            audio_path = Path(temp_path)
            with os.fdopen(fd, "wb") as output:
                body_size = self._write_request_body(output)
                output.flush()

            if body_size == 0 or not _matches_audio_container(audio_path, mime_type):
                self._send_json(415, {"error": "request body is not a supported audio file"})
                return

            inference_started_at = time.monotonic()
            inference_future = self.inference_executor.submit(
                _transcribe, self.asr_model, audio_path, temp_dir=self.temp_dir
            )
            try:
                transcript, segments = inference_future.result(timeout=self.inference_timeout_seconds)
            except concurrent.futures.TimeoutError:
                _log_inference("timeout", inference_started_at)
                _cleanup_after_future(inference_future, audio_path)
                self._send_json(504, {"error": "transcription timed out; retry later"})
                return
            except Exception:
                _log_inference("failed", inference_started_at)
                self._send_json(500, {"error": "transcription failed; retry later"})
                return

            _log_inference("succeeded", inference_started_at)
            response_payload: dict[str, object] = {"text": transcript, "model": MODEL_ID}
            if segments:
                response_payload["segments"] = segments
            self._send_json(200, response_payload)
        except RequestBodyTooLarge:
            self._send_json(413, {"error": "audio file exceeds the 25 MB limit"})
        except RequestBodyTimeout:
            self._send_json(408, {"error": "request body timed out"})
        except RequestBodyError:
            self._send_json(400, {"error": "invalid request body"})
        except OSError:
            self._send_json(500, {"error": "audio could not be processed; retry later"})
        finally:
            if audio_path is not None:
                if inference_future is None or inference_future.done():
                    _safe_unlink(audio_path)
                else:
                    _cleanup_after_future(inference_future, audio_path)

    def send_error(self, code: int, _message: str | None = None, _explain: str | None = None) -> None:
        # Avoid BaseHTTPRequestHandler's HTML error body and request-line logging.
        messages = {
            400: "invalid request",
            404: "not found",
            405: "method not allowed",
        }
        self._send_json(code, {"error": messages.get(code, "request failed")})


def _handler_class(
    model: object,
    service_token: str,
    *,
    inference_timeout_seconds: float = INFERENCE_TIMEOUT_SECONDS,
    request_read_timeout_seconds: float = REQUEST_READ_TIMEOUT_SECONDS,
    temp_dir: str | None = None,
) -> type[TranscriptionHandler]:
    return type(
        "ConfiguredHandler",
        (TranscriptionHandler,),
        {
            "asr_model": model,
            "service_token": service_token,
            "inference_timeout_seconds": inference_timeout_seconds,
            "request_read_timeout_seconds": request_read_timeout_seconds,
            "temp_dir": temp_dir,
        },
    )


class LoopbackHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, _request: object, _client_address: object) -> None:
        # Socket errors can involve private request bytes. Keep server logs empty.
        return


def main() -> int:
    service_token = os.environ.get("QWEN_ASR_SERVICE_TOKEN", "")
    if not service_token:
        print("QWEN_ASR_SERVICE_TOKEN is required", file=sys.stderr)
        return 2

    try:
        model = _load_model()
    except Exception:
        print("local Qwen ASR model is unavailable", file=sys.stderr)
        return 1

    handler_class = _handler_class(model, service_token)
    try:
        server = LoopbackHTTPServer((LOOPBACK_HOST, DEFAULT_PORT), handler_class)
    except OSError:
        print("Qwen ASR service could not bind to loopback", file=sys.stderr)
        return 1

    print(f"Qwen ASR service ready on http://{LOOPBACK_HOST}:{DEFAULT_PORT}/transcribe")
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
