import { NextResponse } from "next/server";
import { detectAudioContentType, MAX_AUDIO_FILE_SIZE, validateAudioUploadMetadata } from "@/lib/audio/validation";
import { isMeetingId } from "@/lib/meetings/validation";

const BUCKET = "meeting-audio";

type RouteContext = { params: Promise<{ meetingId: string }> };
type User = { id: string };
type Meeting = { audio_path: string | null };

type SharedDependencies = {
  getVerifiedUser: () => Promise<User | null>;
  getMeeting: (userId: string, meetingId: string) => Promise<{ meeting: Meeting | null; error: boolean }>;
  removeObject: (path: string) => Promise<{ error: boolean }>;
};

export type AudioUploadDependencies = SharedDependencies & {
  hasServiceRoleConfig: () => boolean;
  getPublicProjectUrl: () => string | null;
  createSignedUpload: (path: string) => Promise<{ token: string | null; error: boolean }>;
};

export type AudioCompletionDependencies = SharedDependencies & {
  downloadObject: (path: string) => Promise<{ file: Blob | null; missing: boolean; error: boolean }>;
  finalizeAudio: (input: {
    userId: string;
    meetingId: string;
    path: string;
    contentType: string;
    size: number;
  }) => Promise<{ result: string | null; error: "audio_already_attached" | "meeting_not_found" | "unknown" | null }>;
};

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function getResumableEndpoint(projectUrl: string) {
  const url = new URL(projectUrl);
  if (url.hostname.endsWith(".supabase.co") && !url.hostname.endsWith(".storage.supabase.co")) {
    const projectRef = url.hostname.slice(0, -".supabase.co".length);
    url.hostname = `${projectRef}.storage.supabase.co`;
  }
  url.pathname = "/storage/v1/upload/resumable";
  url.search = "";
  return url.toString().replace(/\/$/, "");
}

export function createAudioUploadHandlers(dependencies: AudioUploadDependencies) {
  return {
    async POST(request: Request, { params }: RouteContext) {
      const user = await dependencies.getVerifiedUser();
      if (!user) return jsonError("Sesi tidak berlaku. Masuk kembali untuk mengunggah audio.", 401);

      const { meetingId } = await params;
      if (!isMeetingId(meetingId)) return jsonError("Rapat tidak ditemukan.", 404);

      let payload: unknown;
      try {
        payload = await request.json();
      } catch {
        return jsonError("Data file audio tidak valid.", 400);
      }
      if (!payload || typeof payload !== "object") return jsonError("Data file audio tidak valid.", 400);

      const metadata = payload as Record<string, unknown>;
      const name = typeof metadata.name === "string" ? metadata.name : "";
      const type = typeof metadata.type === "string" ? metadata.type : "";
      const size = typeof metadata.size === "number" ? metadata.size : Number.NaN;
      const validated = validateAudioUploadMetadata({ name, type, size });
      if (!validated) return jsonError("Format atau ukuran audio tidak valid. Gunakan MP3, M4A, WAV, atau WebM hingga 100 MB.", 400);
      if (!dependencies.hasServiceRoleConfig()) return jsonError("Supabase server belum dikonfigurasi untuk menyelesaikan unggahan.", 503);

      try {
        const { meeting, error } = await dependencies.getMeeting(user.id, meetingId);
        if (error) return jsonError("Rapat belum dapat diperiksa.", 503);
        if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);
        if (meeting.audio_path) return jsonError("Audio sudah tersimpan untuk rapat ini.", 409);

        const path = `${user.id}/${meetingId}/audio`;
        const { token, error: signError } = await dependencies.createSignedUpload(path);
        if (signError || !token) return jsonError("Unggahan privat belum dapat disiapkan. Coba lagi.", 503);

        // A token is not returned if deletion won the race while Storage signed it.
        const { meeting: currentMeeting, error: recheckError } = await dependencies.getMeeting(user.id, meetingId);
        if (recheckError) return jsonError("Rapat belum dapat diperiksa.", 503);
        if (!currentMeeting) return jsonError("Rapat tidak ditemukan.", 404);
        if (currentMeeting.audio_path) return jsonError("Audio sudah tersimpan untuk rapat ini.", 409);

        const projectUrl = dependencies.getPublicProjectUrl();
        if (!projectUrl) return jsonError("Supabase belum dikonfigurasi.", 503);

        return NextResponse.json({
          bucket: BUCKET,
          path,
          token,
          contentType: validated.contentType,
          resumableEndpoint: getResumableEndpoint(projectUrl),
        });
      } catch {
        return jsonError("Unggahan privat belum dapat disiapkan. Coba lagi.", 503);
      }
    },

    async DELETE(_request: Request, { params }: RouteContext) {
      const user = await dependencies.getVerifiedUser();
      if (!user) return jsonError("Sesi tidak berlaku.", 401);

      const { meetingId } = await params;
      if (!isMeetingId(meetingId)) return jsonError("Rapat tidak ditemukan.", 404);

      try {
        const { meeting, error } = await dependencies.getMeeting(user.id, meetingId);
        if (error) return jsonError("Unggahan belum dapat dibersihkan.", 503);
        if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);
        if (meeting.audio_path) return NextResponse.json({ removed: false });

        const path = `${user.id}/${meetingId}/audio`;
        const { error: removeError } = await dependencies.removeObject(path);
        if (removeError) return jsonError("Unggahan terputus belum dapat dibersihkan. Coba lagi.", 503);
        return NextResponse.json({ removed: true });
      } catch {
        return jsonError("Unggahan terputus belum dapat dibersihkan. Coba lagi.", 503);
      }
    },
  };
}

export function createAudioCompletionHandler(dependencies: AudioCompletionDependencies) {
  return async function POST(_request: Request, { params }: RouteContext) {
    const user = await dependencies.getVerifiedUser();
    if (!user) return jsonError("Sesi tidak berlaku. Masuk kembali untuk menyelesaikan unggahan.", 401);

    const { meetingId } = await params;
    if (!isMeetingId(meetingId)) return jsonError("Rapat tidak ditemukan.", 404);

    try {
      const { meeting, error } = await dependencies.getMeeting(user.id, meetingId);
      if (error) return jsonError("Rapat belum dapat diperiksa.", 503);
      if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);

      const path = `${user.id}/${meetingId}/audio`;
      if (meeting.audio_path === path) return NextResponse.json({ status: "already_complete" });
      if (meeting.audio_path) return jsonError("Audio lain sudah tersimpan untuk rapat ini.", 409);

      const { file, missing, error: downloadError } = await dependencies.downloadObject(path);
      if (downloadError) {
        return missing
          ? jsonError("File unggahan belum tersedia.", 409)
          : jsonError("File unggahan belum dapat diperiksa. Coba lagi.", 503);
      }
      if (!file) return jsonError("File unggahan belum dapat diperiksa. Coba lagi.", 503);
      if (file.size <= 0 || file.size > MAX_AUDIO_FILE_SIZE) {
        const { error: removeError } = await dependencies.removeObject(path);
        if (removeError) return jsonError("File unggahan tidak valid dan belum dapat dibersihkan. Coba lagi.", 503);
        return jsonError("Ukuran audio tidak valid. Batas maksimum 100 MB.", 400);
      }

      const content = new Uint8Array(await file.arrayBuffer());
      const contentType = detectAudioContentType(content);
      if (!contentType || file.type.split(";")[0]?.trim().toLowerCase() !== contentType) {
        const { error: removeError } = await dependencies.removeObject(path);
        if (removeError) return jsonError("File unggahan tidak valid dan belum dapat dibersihkan. Coba lagi.", 503);
        return jsonError("Isi file tidak cocok dengan format audio yang didukung.", 400);
      }

      const { result, error: finalizeError } = await dependencies.finalizeAudio({
        userId: user.id,
        meetingId,
        path,
        contentType,
        size: file.size,
      });
      if (finalizeError === "audio_already_attached") return jsonError("Audio lain sudah tersimpan untuk rapat ini.", 409);
      if (finalizeError === "meeting_not_found") return jsonError("Rapat tidak ditemukan.", 404);
      if (finalizeError) return jsonError("Audio belum dapat disimpan ke rapat. Coba lagi.", 503);

      return NextResponse.json({ status: result === "existing" ? "already_complete" : "queued" });
    } catch {
      return jsonError("Audio belum dapat disimpan ke rapat. Coba lagi.", 503);
    }
  };
}
