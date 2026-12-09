import type { SupabaseClient } from "@supabase/supabase-js";

const MAX_SEARCH_QUERY_LENGTH = 120;

export function normalizeMeetingSearchQuery(rawQuery: string | undefined | null): string {
  if (!rawQuery) return "";
  return rawQuery
    .replace(/[,()%_\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

export function listMeetingsForOwner(
  supabase: SupabaseClient,
  ownerId: string,
  searchQuery?: string | null,
) {
  let query = supabase
    .from("meetings")
    .select("id, title, meeting_date, status, created_at")
    .eq("owner_id", ownerId);

  const normalized = normalizeMeetingSearchQuery(searchQuery);
  if (normalized) {
    const pattern = `%${normalized}%`;
    query = query.or(
      `title.ilike.${pattern},edited_transcript.ilike.${pattern},raw_transcript.ilike.${pattern}`,
    );
  }

  return query.order("created_at", { ascending: false });
}

export function getMeetingForOwner(supabase: SupabaseClient, meetingId: string, ownerId: string) {
  return supabase
    .from("meetings")
    .select("id, title, meeting_date, status, audio_path, audio_mime, audio_size, raw_transcript, edited_transcript, raw_speaker_segments, edited_speaker_segments, notes_json, notes_needs_regeneration, error_code, created_at")
    .eq("id", meetingId)
    .eq("owner_id", ownerId)
    .maybeSingle();
}

export function createMeetingForOwner(
  supabase: SupabaseClient,
  ownerId: string,
  title: string,
  meetingDate: string,
) {
  return supabase
    .from("meetings")
    .insert({ owner_id: ownerId, title, meeting_date: meetingDate })
    .select("id")
    .single();
}
