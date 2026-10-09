import { NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/auth";
import { validateAudioUploadMetadata } from "@/lib/audio/validation";
import { isMeetingId } from "@/lib/meetings/validation";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { hasSupabaseServiceRoleConfig } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const BUCKET = "meeting-audio";

type RouteContext = { params: Promise<{ meetingId: string }> };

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

export async function POST(request: Request, { params }: RouteContext) {
  const user = await getVerifiedUser();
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
  if (!validated) return jsonError("Format atau ukuran audio tidak valid. Gunakan MP3, M4A, WAV, atau WebM hingga 25 MB.", 400);
  if (!hasSupabaseServiceRoleConfig()) return jsonError("Supabase server belum dikonfigurasi untuk menyelesaikan unggahan.", 503);

  try {
    const supabase = await createSupabaseServerClient();
    const { data: meeting, error: meetingError } = await supabase
      .from("meetings")
      .select("id, audio_path")
      .eq("id", meetingId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (meetingError) return jsonError("Rapat belum dapat diperiksa.", 503);
    if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);
    if (meeting.audio_path) return jsonError("Audio sudah tersimpan untuk rapat ini.", 409);

    const path = `${user.id}/${meetingId}/audio`;
    const { data: signedUpload, error: signError } = await supabase.storage
      .from(BUCKET)
      .createSignedUploadUrl(path);

    if (signError || !signedUpload) return jsonError("Unggahan privat belum dapat disiapkan. Coba lagi.", 503);
    const config = getSupabasePublicConfig();
    if (!config) return jsonError("Supabase belum dikonfigurasi.", 503);

    return NextResponse.json({
      bucket: BUCKET,
      path,
      token: signedUpload.token,
      contentType: validated.contentType,
      resumableEndpoint: getResumableEndpoint(config.url),
    });
  } catch {
    return jsonError("Unggahan privat belum dapat disiapkan. Coba lagi.", 503);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await getVerifiedUser();
  if (!user) return jsonError("Sesi tidak berlaku.", 401);

  const { meetingId } = await params;
  if (!isMeetingId(meetingId)) return jsonError("Rapat tidak ditemukan.", 404);

  try {
    const supabase = await createSupabaseServerClient();
    const { data: meeting, error } = await supabase
      .from("meetings")
      .select("audio_path")
      .eq("id", meetingId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (error) return jsonError("Unggahan belum dapat dibersihkan.", 503);
    if (!meeting) return jsonError("Rapat tidak ditemukan.", 404);
    if (meeting.audio_path) return NextResponse.json({ removed: false });

    const path = `${user.id}/${meetingId}/audio`;
    const { error: removeError } = await supabase.storage.from(BUCKET).remove([path]);
    if (removeError) return jsonError("Unggahan terputus belum dapat dibersihkan. Coba lagi.", 503);
    return NextResponse.json({ removed: true });
  } catch {
    return jsonError("Unggahan terputus belum dapat dibersihkan. Coba lagi.", 503);
  }
}
