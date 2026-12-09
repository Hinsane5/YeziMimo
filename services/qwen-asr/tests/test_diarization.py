"""Tests for offline local speaker diarization and /transcribe segments output."""

from __future__ import annotations

import io
import json
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import soundfile as sf

SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

from diarization import diarize_and_transcribe  # noqa: E402
from service import LOOPBACK_HOST, LoopbackHTTPServer, _handler_class  # noqa: E402


def _make_synthetic_two_speaker_wav(sample_rate: int = 16000) -> bytes:
    """Create a synthetic WAV with 3 turns: Speaker 1 -> Speaker 2 -> Speaker 1."""
    t_turn = np.linspace(0.0, 0.7, int(sample_rate * 0.7), endpoint=False, dtype=np.float32)
    silence = np.zeros(int(sample_rate * 0.5), dtype=np.float32)

    # Low-pitched voice profile (Speaker 1)
    speaker_a = (0.45 * np.sin(2 * np.pi * 180.0 * t_turn) + 0.15 * np.sin(2 * np.pi * 360.0 * t_turn)).astype(
        np.float32
    )
    # High-pitched voice profile (Speaker 2)
    speaker_b = (0.45 * np.sin(2 * np.pi * 1400.0 * t_turn) + 0.15 * np.sin(2 * np.pi * 2800.0 * t_turn)).astype(
        np.float32
    )

    audio = np.concatenate([speaker_a, silence, speaker_b, silence, speaker_a])
    buf = io.BytesIO()
    sf.write(buf, audio, sample_rate, format="WAV")
    return buf.getvalue()


class FakeMultiTurnModel:
    def __init__(self) -> None:
        self.calls = 0

    def transcribe(self, *, audio: str, language: object = None) -> list[object]:
        self.calls += 1
        return [SimpleNamespace(text=f"Giliran bicara ke-{self.calls}")]


class DiarizationTests(unittest.TestCase):
    def test_diarize_and_transcribe_separates_two_synthetic_speakers(self) -> None:
        wav_bytes = _make_synthetic_two_speaker_wav()
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = Path(tmp) / "meeting.wav"
            wav_path.write_bytes(wav_bytes)

            counter = 0

            def fake_transcribe(_slice: Path) -> str:
                nonlocal counter
                counter += 1
                return f"Segmen {counter}"

            segments = diarize_and_transcribe(wav_path, fake_transcribe, temp_dir=tmp)

        self.assertEqual(len(segments), 3)
        self.assertEqual(segments[0]["speaker"], "Pembicara 1")
        self.assertEqual(segments[1]["speaker"], "Pembicara 2")
        self.assertEqual(segments[2]["speaker"], "Pembicara 1")
        self.assertEqual([s["text"] for s in segments], ["Segmen 1", "Segmen 2", "Segmen 3"])

    def test_diarize_and_transcribe_supports_mp3_and_mp4_containers(self) -> None:
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            self.skipTest("ffmpeg is not available")

        wav_bytes = _make_synthetic_two_speaker_wav()
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = Path(tmp) / "meeting.wav"
            wav_path.write_bytes(wav_bytes)

            for extension, codec_args in (
                (".mp3", ["-c:a", "libmp3lame", "-b:a", "128k"]),
                (".m4a", ["-c:a", "aac", "-b:a", "128k"]),
            ):
                with self.subTest(extension=extension):
                    encoded_path = Path(tmp) / f"meeting{extension}"
                    subprocess.run(
                        [ffmpeg, "-y", "-v", "error", "-i", str(wav_path), *codec_args, str(encoded_path)],
                        check=True,
                    )
                    counter = 0

                    def fake_transcribe(_slice: Path) -> str:
                        nonlocal counter
                        counter += 1
                        return f"Segmen {counter}"

                    segments = diarize_and_transcribe(encoded_path, fake_transcribe, temp_dir=tmp)
                    self.assertEqual(len(segments), 3)
                    self.assertEqual(segments[0]["speaker"], "Pembicara 1")
                    self.assertEqual(segments[1]["speaker"], "Pembicara 2")
                    self.assertEqual(segments[2]["speaker"], "Pembicara 1")

    def test_http_transcribe_returns_speaker_segments(self) -> None:
        model = FakeMultiTurnModel()
        token = "test-diarization-token"
        with tempfile.TemporaryDirectory() as tmp:
            handler = _handler_class(model, token, temp_dir=tmp)
            server = LoopbackHTTPServer((LOOPBACK_HOST, 0), handler)
            port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            thread.start()
            try:
                req = urllib.request.Request(
                    f"http://{LOOPBACK_HOST}:{port}/transcribe",
                    data=_make_synthetic_two_speaker_wav(),
                    method="POST",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Content-Type": "audio/wav",
                    },
                )
                with urllib.request.urlopen(req, timeout=10) as resp:
                    self.assertEqual(resp.status, 200)
                    payload = json.loads(resp.read().decode("utf-8"))
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)

        self.assertEqual(payload["model"], "Qwen3-ASR-0.6B")
        self.assertIn("segments", payload)
        self.assertEqual(len(payload["segments"]), 3)
        self.assertEqual(payload["segments"][0]["speaker"], "Pembicara 1")
        self.assertEqual(payload["segments"][1]["speaker"], "Pembicara 2")
        self.assertEqual(payload["segments"][2]["speaker"], "Pembicara 1")
        self.assertIn("Giliran bicara ke-1", payload["text"])


if __name__ == "__main__":
    unittest.main()
