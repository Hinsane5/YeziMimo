"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Upload } from "tus-js-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AudioUploadRequestError, getAudioUploadFailureMessage } from "@/lib/audio/user-messages";
import { createResumableUploadFingerprint } from "@/lib/audio/upload-fingerprint";
import {
  formatAudioDuration,
  getAudioExtensionForMimeType,
  getMicrophoneErrorMessage,
  getSupportedRecorderMimeType,
  MAX_AUDIO_FILE_SIZE,
  validateAudioFile,
} from "@/lib/audio/validation";

type CaptureState = "idle" | "requesting" | "recording" | "stopping";
type LiveStatus = "idle" | "connecting" | "live" | "paused";
type UploadTicket = {
  bucket: string;
  path: string;
  token: string;
  contentType: string;
  resumableEndpoint: string;
};

const RESUMABLE_UPLOAD_THRESHOLD = 6 * 1024 * 1024;

export function AudioCapturePanel({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const [captureState, setCaptureState] = useState<CaptureState>("idle");
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [needsFinalize, setNeedsFinalize] = useState(false);
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("idle");
  const [liveSegments, setLiveSegments] = useState<string[]>([]);
  const mountedRef = useRef(true);
  const recorderFailedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const liveChunkBufferRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const exceededLimitRef = useRef(false);

  async function finalizeUploadedAudio() {
    const response = await fetch(`/api/meetings/${meetingId}/audio/complete`, { method: "POST" });
    const result = await response.json().catch(() => ({})) as { error?: string; status?: string };
    if (!response.ok) {
      const error = new AudioUploadRequestError(result.error ?? "Audio belum dapat disimpan ke rapat.") as AudioUploadRequestError & { status?: number };
      error.status = response.status;
      throw error;
    }
    setNeedsFinalize(false);
    setUploadProgress(100);
    setNoticeMessage("Audio tersimpan secara privat dan masuk antrean pemrosesan.");
    router.refresh();
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/meetings/${meetingId}/audio/complete`, { method: "POST" })
      .then(async (response) => {
        if (cancelled) return;
        if (response.ok) {
          router.refresh();
          return;
        }
        if (response.status >= 500) {
          setNeedsFinalize(true);
          setNoticeMessage("Unggahan sebelumnya perlu diselesaikan. Coba muat ulang atau tekan tombol penyelesaian.");
        }
      })
      .catch(() => {
        // A new upload can still proceed while offline recovery is unavailable.
      });
    return () => { cancelled = true; };
  }, [meetingId, router]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => { track.stop(); });
    };
  }, []);

  function clearPreview() {
    setSelectedFile(null);
    setPreviewUrl(null);
  }

  function closeLiveSocket() {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    liveChunkBufferRef.current = [];
  }

  async function connectLivePreview(mimeType: string) {
    setLiveStatus("connecting");
    try {
      const response = await fetch(`/api/meetings/${meetingId}/realtime-ticket`, { method: "POST" });
      if (!response.ok || !mountedRef.current || recorderRef.current?.state !== "recording") {
        if (mountedRef.current) setLiveStatus("paused");
        return;
      }
      const data = (await response.json()) as { ticket?: string; wsUrl?: string };
      if (!data.ticket || !data.wsUrl) {
        if (mountedRef.current) setLiveStatus("paused");
        return;
      }

      const ws = new WebSocket(`${data.wsUrl}?ticket=${encodeURIComponent(data.ticket)}`);
      wsRef.current = ws;

      ws.addEventListener("open", () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "config", mimeType }));
        }
      });
      ws.addEventListener("message", (event) => {
        if (!mountedRef.current) return;
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string; text?: string };
          if (msg.type === "ready") {
            setLiveStatus("live");
          } else if (msg.type === "transcript" && typeof msg.text === "string" && msg.text.trim()) {
            const text = msg.text.trim();
            setLiveSegments((prev) => [...prev, text]);
          } else if (msg.type === "error") {
            setLiveStatus("paused");
          }
        } catch {
          // Ignore malformed server messages.
        }
      });
      ws.addEventListener("error", () => {
        if (mountedRef.current && recorderRef.current?.state === "recording") {
          setLiveStatus("paused");
        }
      });
      ws.addEventListener("close", () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (mountedRef.current && recorderRef.current?.state === "recording") {
          setLiveStatus("paused");
        }
      });
    } catch {
      if (mountedRef.current) setLiveStatus("paused");
    }
  }

  function finishRecording(recorder: MediaRecorder, mimeType: string) {
    closeLiveSocket();
    setLiveStatus("idle");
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
    setLiveSegments([]);
    setLiveStatus("idle");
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
          setErrorMessage("Rekaman melewati batas 100 MB dan dihentikan. Mulai rekaman yang lebih singkat atau pilih file yang lebih kecil.");
          if (recorder.state === "recording") recorder.stop();
          return;
        }
        chunksRef.current.push(event.data);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          liveChunkBufferRef.current.push(event.data);
          if (liveChunkBufferRef.current.length >= 3) {
            const headerChunk = chunksRef.current[0];
            const batch =
              headerChunk && liveChunkBufferRef.current[0] !== headerChunk
                ? [headerChunk, ...liveChunkBufferRef.current]
                : [...liveChunkBufferRef.current];
            liveChunkBufferRef.current = [];
            const payloadBlob = new Blob(batch, { type: recorder.mimeType || mimeType });
            void payloadBlob.arrayBuffer().then((buf) => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(buf);
              }
            }).catch(() => undefined);
          }
        }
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
      if (livePreviewEnabled) {
        void connectLivePreview(mimeType);
      }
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

  function uploadResumable(file: File, ticket: UploadTicket) {
    return new Promise<void>((resolve, reject) => {
      const upload = new Upload(file, {
        endpoint: ticket.resumableEndpoint,
        fingerprint: createResumableUploadFingerprint,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        headers: {
          "x-signature": ticket.token,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
          "x-upsert": "false",
        },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        chunkSize: RESUMABLE_UPLOAD_THRESHOLD,
        metadata: {
          bucketName: ticket.bucket,
          objectName: ticket.path,
          contentType: ticket.contentType,
          cacheControl: "3600",
        },
        onError: reject,
        onProgress: (bytesUploaded, bytesTotal) => {
          setUploadProgress(Math.floor((bytesUploaded / bytesTotal) * 100));
        },
        onSuccess: () => resolve(),
      });

      void upload.findPreviousUploads().then((previousUploads) => {
        if (previousUploads.length > 0) upload.resumeFromPreviousUpload(previousUploads[0]);
        upload.start();
      }).catch(reject);
    });
  }

  async function uploadSelectedAudio() {
    if (!selectedFile || isUploading) return;
    const validation = validateAudioFile(selectedFile);
    if (!validation.ok) {
      setErrorMessage(validation.message);
      return;
    }

    setIsUploading(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    setUploadProgress(selectedFile.size > RESUMABLE_UPLOAD_THRESHOLD ? 0 : null);
    let objectUploaded = false;

    try {
      const ticketResponse = await fetch(`/api/meetings/${meetingId}/audio/upload`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: selectedFile.name, type: selectedFile.type, size: selectedFile.size }),
      });
      const ticketBody = await ticketResponse.json().catch(() => ({})) as UploadTicket & { error?: string };
      if (!ticketResponse.ok) throw new AudioUploadRequestError(ticketBody.error ?? "Unggahan belum dapat dimulai.");
      const ticket = ticketBody;

      if (selectedFile.size > RESUMABLE_UPLOAD_THRESHOLD) {
        await uploadResumable(selectedFile, ticket);
      } else {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.storage.from(ticket.bucket).uploadToSignedUrl(
          ticket.path,
          ticket.token,
          selectedFile,
          { contentType: ticket.contentType, cacheControl: "3600" },
        );
        if (error) throw error;
      }

      objectUploaded = true;
      setNeedsFinalize(true);
      await finalizeUploadedAudio();
    } catch (error) {
      if (!objectUploaded) {
        try {
          await finalizeUploadedAudio();
          return;
        } catch (finalizeError) {
          const status = (finalizeError as Error & { status?: number }).status;
          if (status === 400 || status === 409) {
            await fetch(`/api/meetings/${meetingId}/audio/upload`, { method: "DELETE" }).catch(() => undefined);
          } else if (status && status >= 500) {
            setNeedsFinalize(true);
            setNoticeMessage("Unggahan mungkin sudah tersimpan, tetapi belum masuk antrean. Coba selesaikan unggahan lagi.");
          }
        }
      } else {
        const status = (error as AudioUploadRequestError & { status?: number }).status;
        if (status === 400) {
          setNeedsFinalize(false);
          clearPreview();
          setNoticeMessage("File ditolak dan tidak disimpan. Pilih file audio lain yang didukung.");
        } else {
          setNeedsFinalize(true);
          setNoticeMessage("Audio sudah diunggah. Selesaikan penyimpanan agar pemrosesan dapat dimulai.");
        }
      }
      setErrorMessage(getAudioUploadFailureMessage(error));
    } finally {
      setIsUploading(false);
    }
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
          <button className="record-button" type="button" onClick={startRecording} disabled={captureState === "requesting" || isUploading}>
            <span className="record-indicator" aria-hidden="true" />
            {captureState === "requesting" ? "Meminta izin…" : "Mulai merekam"}
          </button>
        )}
        <time className="recording-duration" dateTime={`PT${elapsedSeconds}S`}>
          {formatAudioDuration(elapsedSeconds)}
        </time>
        <span className="audio-control-divider" aria-hidden="true" />
        <label className={`file-picker-button${captureState !== "idle" || isUploading ? " file-picker-disabled" : ""}`} htmlFor="meeting-audio-file">
          Pilih file audio
        </label>
        <input
          id="meeting-audio-file"
          className="visually-hidden-input"
          type="file"
          accept=".mp3,.m4a,.wav,.webm,audio/mpeg,audio/mp4,audio/wav,audio/webm"
          onChange={handleFileChange}
          disabled={captureState !== "idle" || isUploading}
          aria-describedby="audio-file-help"
        />
      </div>
      <p id="audio-file-help" className="audio-file-help">Format MP3, M4A, WAV, atau WebM · maksimum 100 MB (file &gt;25 MB dipecah otomatis di worker). Mikrofon memerlukan izin browser dan HTTPS atau localhost.</p>

      <label className="audio-file-help" style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
        <input
          type="checkbox"
          checked={livePreviewEnabled}
          onChange={(e) => setLivePreviewEnabled(e.currentTarget.checked)}
          disabled={captureState !== "idle"}
        />
        Aktifkan pratinjau transkrip langsung (WebSocket lokal)
      </label>

      {captureState === "recording" || liveSegments.length > 0 ? (
        <div className="audio-preview" aria-live="polite">
          <div className="audio-preview-heading">
            <strong>Pratinjau transkrip langsung</strong>
            <span className="audio-preview-size">
              {liveStatus === "live"
                ? "Terhubung"
                : liveStatus === "connecting"
                  ? "Menghubungkan…"
                  : liveStatus === "paused"
                    ? "Terjeda — rekaman tetap berjalan"
                    : "Selesai"}
            </span>
          </div>
          <p className="audio-file-help">
            Draf pratinjau sementara — hasil transkrip final dan notulen tetap diproses setelah rekaman diunggah.
          </p>
          {liveSegments.length > 0 ? (
            <p style={{ whiteSpace: "pre-wrap", marginTop: "0.5rem" }}>{liveSegments.join(" ")}</p>
          ) : (
            <p className="audio-file-help">Menunggu ucapan dari mikrofon…</p>
          )}
        </div>
      ) : null}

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

      {selectedFile && !needsFinalize ? (
        <button className="record-button audio-upload-button" type="button" onClick={uploadSelectedAudio} disabled={isUploading}>
          {isUploading ? "Mengunggah audio…" : "Unggah audio ke rapat"}
        </button>
      ) : null}

      {isUploading ? (
        <div className="audio-upload-progress" aria-live="polite">
          <progress max={100} value={uploadProgress ?? undefined} aria-label="Progres unggah audio" />
          <span>{uploadProgress === null ? "Mengunggah…" : `${uploadProgress}%`}</span>
        </div>
      ) : null}

      {needsFinalize && !isUploading ? (
        <button className="file-picker-button audio-upload-button" type="button" onClick={() => {
          setIsUploading(true);
          setErrorMessage(null);
          void finalizeUploadedAudio().catch((error: unknown) => {
            setNeedsFinalize(true);
            setErrorMessage(getAudioUploadFailureMessage(error));
          }).finally(() => setIsUploading(false));
        }}>
          Selesaikan unggahan audio
        </button>
      ) : null}
    </div>
  );
}
