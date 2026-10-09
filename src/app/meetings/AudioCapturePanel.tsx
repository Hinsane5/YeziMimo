"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  formatAudioDuration,
  getAudioExtensionForMimeType,
  getMicrophoneErrorMessage,
  getSupportedRecorderMimeType,
  MAX_AUDIO_FILE_SIZE,
  validateAudioFile,
} from "@/lib/audio/validation";

type CaptureState = "idle" | "requesting" | "recording" | "stopping";

export function AudioCapturePanel() {
  const [captureState, setCaptureState] = useState<CaptureState>("idle");
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const recorderFailedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const exceededLimitRef = useRef(false);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => { track.stop(); });
    };
  }, []);

  function clearPreview() {
    setSelectedFile(null);
    setPreviewUrl(null);
  }

  function finishRecording(recorder: MediaRecorder, mimeType: string) {
    if (durationTimerRef.current) clearInterval(durationTimerRef.current);
    durationTimerRef.current = null;
    setCaptureState("idle");
    streamRef.current?.getTracks().forEach((track) => { track.stop(); });
    streamRef.current = null;
    recorderRef.current = null;

    if (!mountedRef.current) {
      chunksRef.current = [];
      return;
    }

    if (exceededLimitRef.current) {
      chunksRef.current = [];
      exceededLimitRef.current = false;
      return;
    }

    if (recorderFailedRef.current) {
      chunksRef.current = [];
      recorderFailedRef.current = false;
      return;
    }

    const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType });
    chunksRef.current = [];
    const finalMimeType = blob.type || mimeType;
    const extension = getAudioExtensionForMimeType(finalMimeType);
    const file = new File([blob], `rekaman-${new Date().toISOString().replaceAll(":", "-")}.${extension}`, {
      type: finalMimeType,
    });
    const validation = validateAudioFile(file);

    if (!validation.ok) {
      setErrorMessage(validation.message);
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setNoticeMessage("Rekaman siap didengarkan. Audio masih tersimpan di perangkat ini dan belum diunggah.");
  }

  async function startRecording() {
    setErrorMessage(null);
    setNoticeMessage(null);
    setElapsedSeconds(0);
    clearPreview();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMessage("Browser ini tidak menyediakan akses mikrofon. Coba gunakan HTTPS atau pilih file audio.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setErrorMessage("Browser ini belum mendukung perekaman audio. Pilih file MP3, M4A, WAV, atau WebM.");
      return;
    }

    const mimeType = getSupportedRecorderMimeType((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mimeType) {
      setErrorMessage("Browser ini tidak mendukung format rekaman yang kompatibel. Pilih file audio sebagai gantinya.");
      return;
    }

    setCaptureState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => { track.stop(); });
        return;
      }
      setPermissionGranted(true);
    } catch (error) {
      setCaptureState("idle");
      setErrorMessage(getMicrophoneErrorMessage(error));
      return;
    }

    try {
      const recorder = new MediaRecorder(stream, { mimeType });
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      exceededLimitRef.current = false;
      recorderFailedRef.current = false;
      let recordedSize = 0;

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size === 0) return;
        recordedSize += event.data.size;
        if (recordedSize > MAX_AUDIO_FILE_SIZE) {
          exceededLimitRef.current = true;
          setErrorMessage("Rekaman melewati batas 25 MB dan dihentikan. Mulai rekaman yang lebih singkat atau pilih file yang lebih kecil.");
          if (recorder.state === "recording") recorder.stop();
          return;
        }
        chunksRef.current.push(event.data);
      });
      recorder.addEventListener("stop", () => finishRecording(recorder, mimeType), { once: true });
      recorder.addEventListener("error", () => {
        recorderFailedRef.current = true;
        setErrorMessage("Perekaman terganggu. Coba lagi atau pilih file audio.");
        if (recorder.state === "recording") recorder.stop();
      }, { once: true });

      recorder.start(1000);
      startTimeRef.current = Date.now();
      setCaptureState("recording");
      durationTimerRef.current = setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
        }
      }, 250);
    } catch {
      stream.getTracks().forEach((track) => { track.stop(); });
      streamRef.current = null;
      recorderRef.current = null;
      setCaptureState("idle");
      setErrorMessage("Perekaman tidak dapat dimulai dengan format browser ini. Pilih file audio sebagai gantinya.");
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder?.state !== "recording") return;
    setCaptureState("stopping");
    if (startTimeRef.current !== null) {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }
    recorder.stop();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setErrorMessage(null);
    setNoticeMessage(null);
    clearPreview();
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    const validation = validateAudioFile(file);
    if (!validation.ok) {
      setErrorMessage(validation.message);
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setNoticeMessage("File siap didengarkan. Audio belum diunggah.");
  }

  const permissionLabel = permissionGranted
    ? "Izin mikrofon diberikan"
    : captureState === "requesting"
      ? "Menunggu izin mikrofon"
      : "Izin mikrofon diminta saat mulai merekam";

  return (
    <div className="audio-capture-panel">
      <div className="consent-reminder" role="note">
        <span className="consent-reminder-icon" aria-hidden="true">i</span>
        <p>Minta persetujuan semua peserta sebelum merekam rapat.</p>
      </div>

      <div className="microphone-status" role="status">
        <span className={`microphone-status-dot${permissionGranted ? " microphone-status-granted" : ""}`} aria-hidden="true" />
        {permissionLabel}
      </div>

      <div className="audio-capture-controls">
        {captureState === "recording" || captureState === "stopping" ? (
          <button className="record-button record-button-active" type="button" onClick={stopRecording} disabled={captureState === "stopping"}>
            <span className="record-indicator" aria-hidden="true" />
            {captureState === "stopping" ? "Mengakhiri rekaman…" : "Berhenti merekam"}
          </button>
        ) : (
          <button className="record-button" type="button" onClick={startRecording} disabled={captureState === "requesting"}>
            <span className="record-indicator" aria-hidden="true" />
            {captureState === "requesting" ? "Meminta izin…" : "Mulai merekam"}
          </button>
        )}
        <time className="recording-duration" dateTime={`PT${elapsedSeconds}S`}>
          {formatAudioDuration(elapsedSeconds)}
        </time>
        <span className="audio-control-divider" aria-hidden="true" />
        <label className={`file-picker-button${captureState !== "idle" ? " file-picker-disabled" : ""}`} htmlFor="meeting-audio-file">
          Pilih file audio
        </label>
        <input
          id="meeting-audio-file"
          className="visually-hidden-input"
          type="file"
          accept=".mp3,.m4a,.wav,.webm,audio/mpeg,audio/mp4,audio/wav,audio/webm"
          onChange={handleFileChange}
          disabled={captureState !== "idle"}
          aria-describedby="audio-file-help"
        />
      </div>
      <p id="audio-file-help" className="audio-file-help">Format MP3, M4A, WAV, atau WebM · maksimum 25 MB. Mikrofon memerlukan izin browser dan HTTPS atau localhost.</p>

      {errorMessage ? <p className="audio-feedback audio-feedback-error" role="alert">{errorMessage}</p> : null}
      {noticeMessage ? <p className="audio-feedback audio-feedback-notice" role="status">{noticeMessage}</p> : null}

      {selectedFile && previewUrl ? (
        <div className="audio-preview">
          <div className="audio-preview-heading">
            <strong>{selectedFile.name}</strong>
            <span className="audio-preview-size">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
          </div>
          {/* biome-ignore lint/a11y/useMediaCaption: Audio is unprocessed, so captions are not yet available. */}
          <audio controls preload="metadata" src={previewUrl} aria-label="Putar audio yang dipilih" />
        </div>
      ) : null}
    </div>
  );
}
