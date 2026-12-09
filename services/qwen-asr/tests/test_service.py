from __future__ import annotations

import http.client
import io
import json
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from http.server import ThreadingHTTPServer
from pathlib import Path

from service import MODEL_ID, MAX_AUDIO_BYTES, _handler_class


TOKEN = "test-service-token"


class FakeResult:
    def __init__(self, text: str) -> None:
        self.text = text


class FakeModel:
    def __init__(self, text: str = "Rapat dimulai pukul sembilan.", error: Exception | None = None):
        self.text = text
        self.error = error
        self.calls = 0
        self.audio_paths: list[Path] = []

    def transcribe(self, *, audio: str, language: str | None) -> list[FakeResult]:
        self.calls += 1
        self.audio_paths.append(Path(audio))
        if self.error is not None:
            raise self.error
        if language is not None:
            raise AssertionError("service should allow language detection")
        return [FakeResult(self.text)]


class SlowModel(FakeModel):
    def __init__(self, delay: float):
        super().__init__()
        self.delay = delay
        self.started = threading.Event()

    def transcribe(self, *, audio: str, language: str | None) -> list[FakeResult]:
        self.calls += 1
        path = Path(audio)
        self.audio_paths.append(path)
        self.started.set()
        time.sleep(self.delay)
        return [FakeResult(self.text)]


class ServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory(prefix="qwen-asr-test-")
        self.model = FakeModel()
        handler = _handler_class(
            self.model,
            TOKEN,
            inference_timeout_seconds=1,
            request_read_timeout_seconds=1,
            temp_dir=self.temp_dir.name,
        )
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.server.daemon_threads = True
        self.server_thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.server_thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.server_thread.join(timeout=2)
        self.temp_dir.cleanup()

    def post(
        self,
        body: bytes,
        *,
        mime: str = "audio/wav",
        authorization: str | None = f"Bearer {TOKEN}",
    ) -> tuple[int, dict[str, str]]:
        headers = {"Content-Type": mime}
        if authorization is not None:
            headers["Authorization"] = authorization
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("POST", "/transcribe", body=body, headers=headers)
        response = connection.getresponse()
        payload = json.loads(response.read())
        status = response.status
        connection.close()
        return status, payload

    def test_binds_only_to_loopback_and_success_returns_contract(self) -> None:
        log_output = io.StringIO()
        with redirect_stdout(log_output):
            status, payload = self.post(valid_wav())

        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        self.assertEqual(status, 200)
        self.assertEqual(payload, {"text": self.model.text, "model": MODEL_ID})
        log_record = json.loads(log_output.getvalue())
        self.assertEqual(log_record["event"], "qwen_inference")
        self.assertEqual(log_record["outcome"], "succeeded")
        self.assertEqual(log_record["model"], MODEL_ID)
        self.assertIsInstance(log_record["duration_ms"], int)
        self.assertNotIn(self.model.text, log_output.getvalue())
        self.assertNotIn("synthetic", log_output.getvalue())
        self.assertNotIn(TOKEN, log_output.getvalue())
        self.assertEqual(self.model.calls, 1)
        self.assertEqual(self.model.audio_paths[0].suffix, ".wav")
        self.assertFalse(self.model.audio_paths[0].exists())

    def test_accepts_each_supported_mime_with_its_container_signature(self) -> None:
        cases = (
            ("audio/mpeg", b"ID3synthetic-mp3", ".mp3"),
            ("audio/mp4", b"\x00\x00\x00\x18ftypM4A synthetic-m4a", ".m4a"),
            ("audio/x-m4a", b"\x00\x00\x00\x18ftypM4A synthetic-m4a", ".m4a"),
            ("audio/wav", valid_wav(), ".wav"),
            ("audio/x-wav", valid_wav(), ".wav"),
            ("audio/vnd.wave", valid_wav(), ".wav"),
            ("audio/webm", valid_webm(), ".webm"),
        )
        for mime_type, audio, extension in cases:
            with self.subTest(mime_type=mime_type):
                status, payload = self.post(audio, mime=mime_type)
                self.assertEqual(status, 200)
                self.assertEqual(payload["model"], MODEL_ID)
                self.assertEqual(self.model.audio_paths[-1].suffix, extension)
                self.assertFalse(self.model.audio_paths[-1].exists())

    def test_requires_bearer_token_before_inference(self) -> None:
        status, payload = self.post(valid_wav(), authorization="Bearer wrong-token")

        self.assertEqual(status, 401)
        self.assertEqual(payload, {"error": "unauthorized"})
        self.assertEqual(self.model.calls, 0)
        self.assertEqual(list(Path(self.temp_dir.name).iterdir()), [])

    def test_rejects_content_length_above_25_mib_without_reading_body(self) -> None:
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.putrequest("POST", "/transcribe")
        connection.putheader("Authorization", f"Bearer {TOKEN}")
        connection.putheader("Content-Type", "audio/wav")
        connection.putheader("Content-Length", str(MAX_AUDIO_BYTES + 1))
        connection.endheaders()
        response = connection.getresponse()
        payload = json.loads(response.read())
        status = response.status
        connection.close()

        self.assertEqual(status, 413)
        self.assertEqual(payload, {"error": "audio file exceeds the 25 MB limit"})
        self.assertEqual(self.model.calls, 0)
        self.assertEqual(list(Path(self.temp_dir.name).iterdir()), [])

    def test_rejects_unsupported_mime(self) -> None:
        status, payload = self.post(b"not audio", mime="application/octet-stream")

        self.assertEqual(status, 415)
        self.assertEqual(payload, {"error": "unsupported audio MIME type"})
        self.assertEqual(self.model.calls, 0)
        self.assertEqual(list(Path(self.temp_dir.name).iterdir()), [])

    def test_rejects_mime_that_does_not_match_container(self) -> None:
        status, payload = self.post(valid_webm(), mime="audio/wav")

        self.assertEqual(status, 415)
        self.assertEqual(payload, {"error": "request body is not a supported audio file"})
        self.assertEqual(self.model.calls, 0)
        self.assertEqual(list(Path(self.temp_dir.name).iterdir()), [])

    def test_model_failure_is_safe_and_temp_file_is_removed(self) -> None:
        self.model.error = RuntimeError("private model detail and transcript")

        log_output = io.StringIO()
        with redirect_stdout(log_output):
            status, payload = self.post(valid_wav())

        self.assertEqual(status, 500)
        self.assertEqual(payload, {"error": "transcription failed; retry later"})
        self.assertNotIn("private", json.dumps(payload))
        log_record = json.loads(log_output.getvalue())
        self.assertEqual(log_record["outcome"], "failed")
        self.assertEqual(log_record["model"], MODEL_ID)
        self.assertIsInstance(log_record["duration_ms"], int)
        self.assertNotIn("private model detail", log_output.getvalue())
        self.assertNotIn("transcript", log_output.getvalue())
        self.assertFalse(self.model.audio_paths[0].exists())

    def test_timeout_returns_safe_error_and_cleans_file_after_inference(self) -> None:
        slow_model = SlowModel(delay=0.2)
        handler = _handler_class(
            slow_model,
            TOKEN,
            inference_timeout_seconds=0.02,
            request_read_timeout_seconds=1,
            temp_dir=self.temp_dir.name,
        )
        self.server.shutdown()
        self.server.server_close()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.server.daemon_threads = True
        self.server_thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.server_thread.start()
        self.port = self.server.server_address[1]

        log_output = io.StringIO()
        with redirect_stdout(log_output):
            status, payload = self.post(valid_wav())

        self.assertEqual(status, 504)
        self.assertEqual(payload, {"error": "transcription timed out; retry later"})
        log_record = json.loads(log_output.getvalue())
        self.assertEqual(log_record["outcome"], "timeout")
        self.assertEqual(log_record["model"], MODEL_ID)
        self.assertIsInstance(log_record["duration_ms"], int)
        self.assertTrue(slow_model.started.wait(timeout=1))
        audio_path = slow_model.audio_paths[0]
        self.assertTrue(audio_path.exists(), "in-flight inference must retain its input file")
        deadline = time.monotonic() + 2
        while audio_path.exists() and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertFalse(audio_path.exists(), "input file should be removed when inference ends")


def valid_wav() -> bytes:
    return b"RIFF\x00\x00\x00\x00WAVE" + b"synthetic-wav-payload"


def valid_webm() -> bytes:
    return b"\x1a\x45\xdf\xa3" + b"synthetic-webm-payload"


if __name__ == "__main__":
    unittest.main()
