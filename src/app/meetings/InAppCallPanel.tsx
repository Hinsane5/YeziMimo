"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type CallRole = "host" | "guest";

type PeerInfo = {
  participantId: string;
  displayName: string;
  role: CallRole;
  audioEnabled: boolean;
  videoEnabled: boolean;
};

type RemotePeerState = PeerInfo & {
  stream: MediaStream | null;
};

type InAppCallPanelProps = {
  participantRole: CallRole;
  meetingId?: string;
  inviteToken?: string;
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
];

export function InAppCallPanel({ participantRole: role, meetingId, inviteToken }: InAppCallPanelProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(role === "host" ? "Host Rapat" : "");
  const [consentChecked, setConsentChecked] = useState(false);
  const [status, setStatus] = useState<"idle" | "connecting" | "connected">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [recordingActive, setRecordingActive] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [peers, setPeers] = useState<RemotePeerState[]>([]);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  // Host-side mixed audio recording refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mixDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const cleanupRecordingGraph = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    mediaRecorderRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    mixDestRef.current = null;
  }, []);

  const leaveCall = useCallback(() => {
    cleanupRecordingGraph();
    for (const pc of peerConnectionsRef.current.values()) {
      pc.close();
    }
    peerConnectionsRef.current.clear();

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }

    setPeers([]);
    setRecordingActive(false);
    setStatus("idle");
  }, [cleanupRecordingGraph]);

  useEffect(() => {
    return () => {
      leaveCall();
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [leaveCall, recordedUrl]);

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const attachRemoteStreamToMixer = useCallback((stream: MediaStream) => {
    if (!audioCtxRef.current || !mixDestRef.current) return;
    if (stream.getAudioTracks().length === 0) return;
    try {
      const source = audioCtxRef.current.createMediaStreamSource(stream);
      source.connect(mixDestRef.current);
    } catch {
      // Ignore if stream cannot be attached
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetParticipantId: string, initiator: boolean) => {
      const existing = peerConnectionsRef.current.get(targetParticipantId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnectionsRef.current.set(targetParticipantId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: "ice_candidate",
            targetParticipantId,
            payload: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (!remoteStream) return;
        attachRemoteStreamToMixer(remoteStream);
        setPeers((prev) =>
          prev.map((p) =>
            p.participantId === targetParticipantId ? { ...p, stream: remoteStream } : p,
          ),
        );
      };

      if (initiator) {
        void (async () => {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: "offer",
            targetParticipantId,
            payload: offer,
          });
        })();
      }

      return pc;
    },
    [attachRemoteStreamToMixer, sendSignal],
  );

  const joinCall = async () => {
    setErrorMessage(null);
    setNoticeMessage(null);

    if (!consentChecked) {
      setErrorMessage("Harap setujui pemberitahuan perekaman dan batas rapat umum terlebih dahulu.");
      return;
    }
    if (role === "guest" && !displayName.trim()) {
      setErrorMessage("Nama tampilan wajib diisi sebelum bergabung.");
      return;
    }

    setStatus("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: videoEnabled,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      let ticketPayload: {
        ticket: string;
        wsUrl: string;
        participantId: string;
        inviteUrlPath?: string;
      };

      if (role === "host") {
        if (!meetingId) throw new Error("ID rapat tidak ditemukan.");
        const res = await fetch(`/api/meetings/${meetingId}/call-ticket`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ displayName }),
        });
        const data = (await res.json()) as {
          ticket?: string;
          wsUrl?: string;
          participantId?: string;
          inviteUrlPath?: string;
          error?: string;
        };
        if (!res.ok || !data.ticket || !data.wsUrl || !data.participantId) {
          throw new Error(data.error || "Gagal memulai ruang panggilan.");
        }
        ticketPayload = {
          ticket: data.ticket,
          wsUrl: data.wsUrl,
          participantId: data.participantId,
          inviteUrlPath: data.inviteUrlPath,
        };
        if (data.inviteUrlPath && typeof window !== "undefined") {
          setInviteUrl(`${window.location.origin}${data.inviteUrlPath}`);
        }
      } else {
        if (!inviteToken) throw new Error("Tautan undangan tidak valid.");
        const res = await fetch("/api/calls/join", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ inviteToken, displayName }),
        });
        const data = (await res.json()) as {
          ticket?: string;
          wsUrl?: string;
          participantId?: string;
          error?: string;
        };
        if (!res.ok || !data.ticket || !data.wsUrl || !data.participantId) {
          throw new Error(data.error || "Gagal bergabung ke ruang panggilan.");
        }
        ticketPayload = {
          ticket: data.ticket,
          wsUrl: data.wsUrl,
          participantId: data.participantId,
        };
      }

      selfIdRef.current = ticketPayload.participantId;
      const ws = new WebSocket(
        `${ticketPayload.wsUrl}?ticket=${encodeURIComponent(ticketPayload.ticket)}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus("connected");
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        switch (msg.type) {
          case "room_state": {
            const existing = (msg.participants as PeerInfo[]) ?? [];
            setPeers(existing.map((p) => ({ ...p, stream: null })));
            setRecordingActive(Boolean(msg.recordingActive));
            for (const p of existing) {
              createPeerConnection(p.participantId, true);
            }
            break;
          }
          case "peer_joined": {
            const peer = msg.participant as PeerInfo;
            setPeers((prev) =>
              prev.some((p) => p.participantId === peer.participantId)
                ? prev
                : [...prev, { ...peer, stream: null }],
            );
            break;
          }
          case "peer_left": {
            const leftId = String(msg.participantId);
            const pc = peerConnectionsRef.current.get(leftId);
            if (pc) {
              pc.close();
              peerConnectionsRef.current.delete(leftId);
            }
            setPeers((prev) => prev.filter((p) => p.participantId !== leftId));
            break;
          }
          case "offer": {
            const fromId = String(msg.fromParticipantId);
            const pc = createPeerConnection(fromId, false);
            await pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({
              type: "answer",
              targetParticipantId: fromId,
              payload: answer,
            });
            break;
          }
          case "answer": {
            const fromId = String(msg.fromParticipantId);
            const pc = peerConnectionsRef.current.get(fromId);
            if (pc) {
              await pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
            }
            break;
          }
          case "ice_candidate": {
            const fromId = String(msg.fromParticipantId);
            const pc = peerConnectionsRef.current.get(fromId);
            if (pc && msg.payload) {
              await pc.addIceCandidate(msg.payload as RTCIceCandidateInit).catch(() => undefined);
            }
            break;
          }
          case "media_state": {
            const pid = String(msg.participantId);
            setPeers((prev) =>
              prev.map((p) =>
                p.participantId === pid
                  ? {
                      ...p,
                      audioEnabled: Boolean(msg.audioEnabled),
                      videoEnabled: Boolean(msg.videoEnabled),
                    }
                  : p,
              ),
            );
            break;
          }
          case "recording_state": {
            setRecordingActive(Boolean(msg.active));
            break;
          }
          case "error": {
            const code = String(msg.code || "unknown");
            if (code === "room_full") {
              setErrorMessage("Ruang panggilan sudah penuh (batas maksimum peserta tercapai).");
              leaveCall();
            }
            break;
          }
        }
      };

      ws.onerror = () => {
        setErrorMessage("Koneksi ke server signaling panggilan gagal. Pastikan `npm run call-ws` aktif.");
        leaveCall();
      };

      ws.onclose = () => {
        setStatus("idle");
      };
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Gagal mengakses mikrofon/kamera.");
      leaveCall();
    }
  };

  const toggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = next;
      }
    }
    sendSignal({ type: "media_state", audioEnabled: next, videoEnabled });
  };

  const toggleVideo = async () => {
    const next = !videoEnabled;
    if (next && localStreamRef.current && localStreamRef.current.getVideoTracks().length === 0) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const [videoTrack] = videoStream.getVideoTracks();
        if (videoTrack) {
          localStreamRef.current.addTrack(videoTrack);
          for (const pc of peerConnectionsRef.current.values()) {
            pc.addTrack(videoTrack, localStreamRef.current);
          }
        }
      } catch {
        setErrorMessage("Izin kamera ditolak atau kamera tidak tersedia.");
        return;
      }
    } else if (localStreamRef.current) {
      for (const track of localStreamRef.current.getVideoTracks()) {
        track.enabled = next;
      }
    }
    setVideoEnabled(next);
    sendSignal({ type: "media_state", audioEnabled, videoEnabled: next });
  };

  const startHostRecording = () => {
    if (role !== "host" || !localStreamRef.current) return;
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const localSource = audioCtx.createMediaStreamSource(localStreamRef.current);
      localSource.connect(dest);

      for (const peer of peers) {
        if (peer.stream && peer.stream.getAudioTracks().length > 0) {
          const remoteSource = audioCtx.createMediaStreamSource(peer.stream);
          remoteSource.connect(dest);
        }
      }

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(dest.stream, { mimeType });
      recordedChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: "audio/webm" });
        setRecordedBlob(blob);
        setRecordedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      };

      audioCtxRef.current = audioCtx;
      mixDestRef.current = dest;
      mediaRecorderRef.current = recorder;
      recorder.start(1000);

      setRecordingActive(true);
      sendSignal({ type: "recording_state", active: true });
    } catch {
      setErrorMessage("Gagal memulai perekaman audio panggilan.");
    }
  };

  const stopHostRecording = () => {
    if (role !== "host") return;
    cleanupRecordingGraph();
    setRecordingActive(false);
    sendSignal({ type: "recording_state", active: false });
    setNoticeMessage("Perekaman dihentikan. Anda dapat meninjau lalu mengunggah rekaman ke rapat.");
  };

  const revokeInviteLink = async () => {
    if (role !== "host" || !meetingId) return;
    setErrorMessage(null);
    const res = await fetch(`/api/meetings/${meetingId}/call-ticket`, { method: "DELETE" });
    const data = (await res.json()) as { inviteUrlPath?: string; error?: string };
    if (!res.ok || !data.inviteUrlPath) {
      setErrorMessage(data.error || "Gagal mencabut tautan undangan.");
      return;
    }
    if (typeof window !== "undefined") {
      setInviteUrl(`${window.location.origin}${data.inviteUrlPath}`);
    }
    setNoticeMessage("Tautan undangan lama telah dicabut dan diganti dengan tautan baru.");
  };

  const uploadRecordedCall = async () => {
    if (role !== "host" || !meetingId || !recordedBlob) return;
    setUploading(true);
    setErrorMessage(null);
    try {
      const ticketRes = await fetch(`/api/meetings/${meetingId}/audio/upload`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileName: "call-recording.webm",
          mimeType: "audio/webm",
          size: recordedBlob.size,
        }),
      });
      const ticketData = (await ticketRes.json()) as {
        signedUrl?: string;
        error?: string;
      };
      if (!ticketRes.ok || !ticketData.signedUrl) {
        throw new Error(ticketData.error || "Gagal menyiapkan unggahan rekaman.");
      }

      const putRes = await fetch(ticketData.signedUrl, {
        method: "PUT",
        headers: { "content-type": "audio/webm" },
        body: recordedBlob,
      });
      if (!putRes.ok) {
        throw new Error("Gagal mengunggah file rekaman ke penyimpanan privat.");
      }

      const completeRes = await fetch(`/api/meetings/${meetingId}/audio/complete`, {
        method: "POST",
      });
      if (!completeRes.ok) {
        throw new Error("Rekaman terunggah, tetapi gagal memicu proses transkripsi.");
      }

      setNoticeMessage("Rekaman panggilan berhasil diunggah dan masuk antrean transkripsi.");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Gagal mengunggah rekaman. Unduh file lokal terlebih dahulu agar tidak hilang.",
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      {recordingActive ? (
        <div
          role="status"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-900"
        >
          ● Perekaman aktif — Audio panggilan sedang direkam oleh host untuk pembuatan draf transkrip dan notulen.
        </div>
      ) : null}

      {errorMessage ? (
        <p className="error-message" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {noticeMessage ? (
        <p className="text-sm text-emerald-800" role="status">
          {noticeMessage}
        </p>
      ) : null}

      {status === "idle" ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <p className="font-semibold">Pemberitahuan Perekaman &amp; Batas Penggunaan</p>
            <p className="mt-1">
              Ruang panggilan ini dapat direkam untuk menghasilkan draf transkrip dan notulen.
              Hanya untuk rapat umum (maks. 6 peserta) — dilarang digunakan untuk konsultasi
              pasien–dokter atau data kesehatan nyata.
            </p>
          </div>

          <label className="block text-sm">
            <span className="font-medium">Nama tampilan</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              maxLength={60}
              className="mt-1 w-full rounded border px-3 py-2 text-sm"
            />
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1"
            />
            <span>
              Saya memahami panggilan ini dapat direkam dan tidak digunakan untuk data kesehatan/pasien nyata.
            </span>
          </label>

          <button
            type="button"
            onClick={() => void joinCall()}
            className="primary-button"
          >
            {role === "host" ? "Mulai ruang panggilan" : "Gabung panggilan"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={toggleAudio} className="secondary-button">
              {audioEnabled ? "Matikan mikrofon" : "Nyalakan mikrofon"}
            </button>
            <button type="button" onClick={() => void toggleVideo()} className="secondary-button">
              {videoEnabled ? "Matikan kamera" : "Nyalakan kamera"}
            </button>
            {role === "host" ? (
              recordingActive ? (
                <button type="button" onClick={stopHostRecording} className="secondary-button">
                  Hentikan perekaman
                </button>
              ) : (
                <button type="button" onClick={startHostRecording} className="primary-button">
                  Rekam panggilan
                </button>
              )
            ) : null}
            <button type="button" onClick={leaveCall} className="secondary-button">
              Keluar panggilan
            </button>
          </div>

          {role === "host" && inviteUrl ? (
            <div className="rounded border p-3 text-xs space-y-2">
              <p className="font-medium">Tautan undangan peserta (maks. 6 peserta):</p>
              <code className="block break-all rounded bg-neutral-100 p-2">{inviteUrl}</code>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteUrl);
                    setNoticeMessage("Tautan undangan disalin.");
                  }}
                  className="secondary-button"
                >
                  Salin tautan
                </button>
                <button
                  type="button"
                  onClick={() => void revokeInviteLink()}
                  className="secondary-button"
                >
                  Cabut &amp; buat tautan baru
                </button>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded border p-2 text-xs">
              <p className="font-medium">
                {displayName || "Anda"} ({role === "host" ? "Host" : "Tamu"}) ·{" "}
                {audioEnabled ? "Mikrofon aktif" : "Mikrofon mati"}
              </p>
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`mt-2 w-full rounded bg-neutral-900 ${videoEnabled ? "h-40" : "hidden"}`}
              />
            </div>

            {peers.map((peer) => (
              <RemotePeerTile key={peer.participantId} peer={peer} />
            ))}
          </div>
        </div>
      )}

      {role === "host" && recordedBlob && recordedUrl ? (
        <div className="rounded border p-3 space-y-2">
          <p className="text-sm font-medium">
            Rekaman panggilan siap ditinjau ({(recordedBlob.size / (1024 * 1024)).toFixed(2)} MB)
          </p>
          <audio controls src={recordedUrl} className="w-full">
            <track kind="captions" />
          </audio>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => void uploadRecordedCall()}
              className="primary-button"
            >
              {uploading ? "Mengunggah..." : "Unggah & proses transkrip"}
            </button>
            <a
              href={recordedUrl}
              download="rekaman-panggilan.webm"
              className="secondary-button"
            >
              Unduh salinan lokal
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RemotePeerTile({ peer }: { peer: RemotePeerState }) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (mediaRef.current && peer.stream) {
      mediaRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div className="rounded border p-2 text-xs">
      <p className="font-medium">
        {peer.displayName} ({peer.role === "host" ? "Host" : "Tamu"}) ·{" "}
        {peer.audioEnabled ? "Mikrofon aktif" : "Mikrofon mati"}
      </p>
      <video
        ref={mediaRef}
        autoPlay
        playsInline
        className={`mt-2 w-full rounded bg-neutral-900 ${peer.videoEnabled ? "h-40" : "h-0"}`}
      >
        <track kind="captions" />
      </video>
    </div>
  );
}
