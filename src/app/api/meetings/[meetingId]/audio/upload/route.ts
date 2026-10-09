import { getVerifiedUser } from "@/lib/auth";
import { createAudioUploadHandlers } from "@/lib/audio/upload-routes";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { hasSupabaseServiceRoleConfig } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const handlers = createAudioUploadHandlers({
  getVerifiedUser,
  hasServiceRoleConfig: hasSupabaseServiceRoleConfig,
  getPublicProjectUrl: () => getSupabasePublicConfig()?.url ?? null,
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
  async createSignedUpload(path) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from("meeting-audio").createSignedUploadUrl(path);
    return { token: data?.token ?? null, error: Boolean(error) };
  },
  async removeObject(path) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.storage.from("meeting-audio").remove([path]);
    return { error: Boolean(error) };
  },
});

export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
