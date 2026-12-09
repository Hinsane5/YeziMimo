"""Offline local speaker segmentation and clustering for Qwen ASR service.

Uses only local audio signal features (energy VAD + spectral band profiles +
agglomerative clustering) with anonymous labels ("Pembicara 1", "Pembicara 2", ...).
Never calls external APIs and never infers real speaker identities.
"""

from __future__ import annotations

from dataclasses import dataclass
import io
from pathlib import Path
import shutil
import subprocess
from typing import Callable

import numpy as np
import soundfile as sf
from scipy.cluster.hierarchy import fcluster, linkage


@dataclass(frozen=True)
class RawSpeechRegion:
    start_sample: int
    end_sample: int
    start_sec: float
    end_sec: float


def _decode_with_ffmpeg(audio_path: Path) -> tuple[np.ndarray, int] | None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    try:
        completed = subprocess.run(
            [
                ffmpeg,
                "-v",
                "error",
                "-i",
                str(audio_path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-f",
                "wav",
                "pipe:1",
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=30,
            check=True,
        )
        if not completed.stdout:
            return None
        samples, sample_rate = sf.read(io.BytesIO(completed.stdout), dtype="float32", always_2d=True)
        if samples.size == 0 or sample_rate <= 0:
            return None
        mono = np.mean(samples, axis=1, dtype=np.float32)
        return mono, int(sample_rate)
    except Exception:
        return None


def _load_mono_audio(audio_path: Path) -> tuple[np.ndarray, int] | None:
    try:
        samples, sample_rate = sf.read(str(audio_path), dtype="float32", always_2d=True)
        if samples.size > 0 and sample_rate > 0:
            mono = np.mean(samples, axis=1, dtype=np.float32)
            return mono, int(sample_rate)
    except Exception:
        pass
    return _decode_with_ffmpeg(audio_path)


def _detect_speech_regions(
    mono: np.ndarray,
    sample_rate: int,
    *,
    frame_sec: float = 0.025,
    min_silence_sec: float = 0.30,
    min_segment_sec: float = 0.25,
) -> list[RawSpeechRegion]:
    frame_size = max(1, int(sample_rate * frame_sec))
    num_frames = len(mono) // frame_size
    if num_frames == 0:
        return []

    trimmed = mono[: num_frames * frame_size].reshape(num_frames, frame_size)
    rms = np.sqrt(np.mean(trimmed * trimmed, axis=1) + 1e-12)
    peak = float(np.max(rms))
    if peak < 1e-4:
        return []

    threshold = max(peak * 0.12, 1e-3)
    active = rms >= threshold

    min_silence_frames = max(1, int(round(min_silence_sec / frame_sec)))
    min_segment_frames = max(1, int(round(min_segment_sec / frame_sec)))

    # Bridge short pauses shorter than min_silence_frames.
    bridged = active.copy()
    silence_run = 0
    in_speech = False
    for idx, is_speech in enumerate(active):
        if is_speech:
            if in_speech and 0 < silence_run < min_silence_frames:
                bridged[idx - silence_run : idx] = True
            in_speech = True
            silence_run = 0
        elif in_speech:
            silence_run += 1

    regions: list[RawSpeechRegion] = []
    start_idx: int | None = None
    for idx, is_speech in enumerate(bridged):
        if is_speech and start_idx is None:
            start_idx = idx
        elif not is_speech and start_idx is not None:
            if idx - start_idx >= min_segment_frames:
                start_sample = start_idx * frame_size
                end_sample = idx * frame_size
                regions.append(
                    RawSpeechRegion(
                        start_sample=start_sample,
                        end_sample=end_sample,
                        start_sec=round(start_sample / sample_rate, 3),
                        end_sec=round(end_sample / sample_rate, 3),
                    )
                )
            start_idx = None

    if start_idx is not None and num_frames - start_idx >= min_segment_frames:
        start_sample = start_idx * frame_size
        end_sample = num_frames * frame_size
        regions.append(
            RawSpeechRegion(
                start_sample=start_sample,
                end_sample=end_sample,
                start_sec=round(start_sample / sample_rate, 3),
                end_sec=round(end_sample / sample_rate, 3),
            )
        )

    return regions


def _extract_speaker_embedding(segment: np.ndarray, sample_rate: int) -> np.ndarray:
    if len(segment) == 0:
        return np.zeros(10, dtype=np.float32)

    window = np.hanning(len(segment)).astype(np.float32)
    power = (np.abs(np.fft.rfft(segment * window)) ** 2) + 1e-12
    freqs = np.fft.rfftfreq(len(segment), d=1.0 / sample_rate)

    # 8 log-spaced frequency bands from 80 Hz to min(4000 Hz, Nyquist)
    nyquist = sample_rate / 2.0
    max_freq = min(4000.0, nyquist)
    edges = np.geomspace(80.0, max(160.0, max_freq), num=9)
    total_power = float(np.sum(power))
    band_ratios = []
    for low, high in zip(edges[:-1], edges[1:]):
        mask = (freqs >= low) & (freqs < high)
        band_ratios.append(float(np.sum(power[mask]) / total_power) if np.any(mask) else 0.0)

    centroid = float(np.sum(freqs * power) / total_power) / max(1.0, max_freq)
    zcr = float(np.mean(np.abs(np.diff(np.signbit(segment).astype(np.int8)))))

    vec = np.array([*band_ratios, centroid, zcr], dtype=np.float32)
    norm = float(np.linalg.norm(vec))
    return vec / norm if norm > 1e-8 else vec


def _assign_speaker_labels(
    embeddings: list[np.ndarray],
    *,
    distance_threshold: float = 0.28,
) -> list[str]:
    count = len(embeddings)
    if count == 0:
        return []
    if count == 1:
        return ["Pembicara 1"]

    matrix = np.vstack(embeddings)
    if np.allclose(matrix, matrix[0]):
        return ["Pembicara 1"] * count

    condensed = linkage(matrix, method="average", metric="cosine")
    raw_clusters = fcluster(condensed, t=distance_threshold, criterion="distance")

    cluster_to_label: dict[int, str] = {}
    labels: list[str] = []
    for cluster_id in raw_clusters:
        cid = int(cluster_id)
        if cid not in cluster_to_label:
            cluster_to_label[cid] = f"Pembicara {len(cluster_to_label) + 1}"
        labels.append(cluster_to_label[cid])
    return labels


def diarize_and_transcribe(
    audio_path: Path,
    transcribe_slice: Callable[[Path], str],
    *,
    temp_dir: str | None = None,
) -> list[dict[str, object]]:
    """Segment audio into speaker turns and transcribe each turn locally."""
    loaded = _load_mono_audio(audio_path)
    if loaded is None:
        return []

    mono, sample_rate = loaded
    regions = _detect_speech_regions(mono, sample_rate)
    if not regions:
        return []

    embeddings = [
        _extract_speaker_embedding(mono[region.start_sample : region.end_sample], sample_rate)
        for region in regions
    ]
    labels = _assign_speaker_labels(embeddings)

    segments: list[dict[str, object]] = []
    for index, (region, speaker) in enumerate(zip(regions, labels)):
        slice_path = (
            Path(temp_dir) / f"{audio_path.stem}-seg-{index}.wav"
            if temp_dir
            else audio_path.with_name(f"{audio_path.stem}-seg-{index}.wav")
        )
        try:
            sf.write(str(slice_path), mono[region.start_sample : region.end_sample], sample_rate)
            text = transcribe_slice(slice_path).strip()
        finally:
            try:
                slice_path.unlink(missing_ok=True)
            except OSError:
                pass

        if not text:
            continue

        if (
            segments
            and segments[-1]["speaker"] == speaker
            and region.start_sec - float(segments[-1]["end_sec"]) <= 0.6
        ):
            segments[-1]["end_sec"] = region.end_sec
            segments[-1]["text"] = f"{segments[-1]['text']} {text}"
        else:
            segments.append(
                {
                    "speaker": speaker,
                    "start_sec": region.start_sec,
                    "end_sec": region.end_sec,
                    "text": text,
                }
            )

    return segments
