import { getVerifiedUser } from "@/lib/auth";
import { createAudioCompletionHandler } from "@/lib/audio/upload-routes";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const handler = createAudioCompletionHandler({
  getVerifiedUser,
  async getMeeting(userId, meetingId) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("meetings")
      .select("audio_path")
      .eq("id", meetingId)
      .eq("owner_id", userId)
      .maybeSingle();
    return { meeting: data, error: Boolean(error) };
  },
  async downloadObject(path) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from("meeting-audio").download(path);
    if (!error) return { file: data, missing: false, error: false };
    const storageError = error as typeof error & { code?: string; status?: number; statusCode?: string };
    const missing = storageError.status === 404 || storageError.statusCode === "404" ||
      storageError.code === "NoSuchKey" || storageError.code === "not_found";
    return { file: null, missing, error: true };
  },
  async removeObject(path) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.storage.from("meeting-audio").remove([path]);
    return { error: Boolean(error) };
  },
  async finalizeAudio({ userId, meetingId, path, contentType, size }) {
    const supabase = createSupabaseServiceRoleClient();
    const { data, error } = await supabase.rpc("finalize_meeting_audio", {
      p_owner_id: userId,
      p_meeting_id: meetingId,
      p_audio_path: path,
      p_audio_mime: contentType,
      p_audio_size: size,
    });
    if (!error) return { result: typeof data === "string" ? data : null, error: null };
    if (error.message.includes("audio_already_attached")) return { result: null, error: "audio_already_attached" };
    if (error.message.includes("meeting_not_found")) return { result: null, error: "meeting_not_found" };
    return { result: null, error: "unknown" };
  },
});

export const POST = handler;
