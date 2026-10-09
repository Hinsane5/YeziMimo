import { NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/auth";
import { detectAudioContentType, MAX_AUDIO_FILE_SIZE } from "@/lib/audio/validation";
import { isMeetingId } from "@/lib/meetings/validation";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const BUCKET = "meeting-audio";
type RouteContext = { params: Promise<{ meetingId: string }> };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(_request: Request, { params }: RouteContext) {
  const user = await getVerifiedUser();
  if (!user) return jsonError("Sesi tidak berlaku. Masuk kembali untuk menyelesaikan unggahan.", 401);

  const { meetingId } = await params;
  if (!isMeetingId(meetingId)) return jsonError("Rapat tidak ditemukan.", 404);

  try {
    const supabase = await createSupabaseServerClient();
    const { data: meeting, error: meetingError } = await supabase
      .from("meetings")
      .select("audio_path")
      .eq("id", meetingId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (meetingError) return jsonError("Rapat belum dapat diperiksa.", 503);
    if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);

    const path = `${user.id}/${meetingId}/audio`;
    if (meeting.audio_path === path) return NextResponse.json({ status: "already_complete" });
    if (meeting.audio_path) return jsonError("Audio lain sudah tersimpan untuk rapat ini.", 409);

    const { data: file, error: downloadError } = await supabase.storage.from(BUCKET).download(path);
    if (downloadError) {
      const storageCode = "code" in downloadError ? String(downloadError.code) : "";
      const isMissing = downloadError.status === 404 || downloadError.statusCode === "404" ||
        storageCode === "NoSuchKey" || storageCode === "not_found";
      return isMissing
        ? jsonError("File unggahan belum tersedia.", 409)
        : jsonError("File unggahan belum dapat diperiksa. Coba lagi.", 503);
    }
    if (!file) return jsonError("File unggahan belum dapat diperiksa. Coba lagi.", 503);
    if (file.size <= 0 || file.size > MAX_AUDIO_FILE_SIZE) {
      await supabase.storage.from(BUCKET).remove([path]);
      return jsonError("Ukuran audio tidak valid. Batas maksimum 25 MB.", 400);
    }

    const header = new Uint8Array(await file.slice(0, Math.min(file.size, 8192)).arrayBuffer());
    const contentType = detectAudioContentType(header);
    if (!contentType || file.type.split(";")[0]?.trim().toLowerCase() !== contentType) {
      await supabase.storage.from(BUCKET).remove([path]);
      return jsonError("Isi file tidak cocok dengan format audio yang didukung.", 400);
    }

    const adminSupabase = createSupabaseServiceRoleClient();
    const { data: result, error: finalizeError } = await adminSupabase.rpc("finalize_meeting_audio", {
      p_owner_id: user.id,
      p_meeting_id: meetingId,
      p_audio_path: path,
      p_audio_mime: contentType,
      p_audio_size: file.size,
    });
    if (finalizeError) {
      if (finalizeError.message.includes("audio_already_attached")) {
        return jsonError("Audio lain sudah tersimpan untuk rapat ini.", 409);
      }
      if (finalizeError.message.includes("meeting_not_found")) return jsonError("Rapat tidak ditemukan.", 404);
      return jsonError("Audio belum dapat disimpan ke rapat. Coba lagi.", 503);
    }

    return NextResponse.json({ status: result === "existing" ? "already_complete" : "queued" });
  } catch {
    return jsonError("Audio belum dapat disimpan ke rapat. Coba lagi.", 503);
  }
}
