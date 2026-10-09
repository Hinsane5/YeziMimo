"use server";

import { redirect } from "next/navigation";
import { requireVerifiedUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMeetingId, validateCreateMeetingInput } from "@/lib/meetings/validation";

function readTextField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function createMeeting(formData: FormData) {
  const user = await requireVerifiedUser();
  const input = validateCreateMeetingInput(
    readTextField(formData, "title"),
    readTextField(formData, "meetingDate"),
  );

  if (!input.ok) {
    redirect(`/meetings?error=${input.field === "title" ? "title" : "date"}`);
  }

  let meetingId: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("meetings")
      .insert({
        owner_id: user.id,
        title: input.value.title,
        meeting_date: input.value.meetingDate,
      })
      .select("id")
      .single();

    if (!error && data) {
      meetingId = data.id;
    }
  } catch {
    redirect("/meetings?error=save");
  }

  if (!meetingId) {
    redirect("/meetings?error=save");
  }

  redirect(`/meetings/${meetingId}`);
}

export async function deleteMeeting(formData: FormData) {
  const user = await requireVerifiedUser();
  const meetingId = readTextField(formData, "meetingId");

  if (!isMeetingId(meetingId)) {
    redirect("/meetings?error=not-found");
  }

  let deleted = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("meetings")
      .delete()
      .eq("id", meetingId)
      .eq("owner_id", user.id)
      .select("id")
      .maybeSingle();

    deleted = !error && Boolean(data);
  } catch {
    redirect(`/meetings/${meetingId}?error=delete`);
  }

  if (!deleted) {
    redirect(`/meetings/${meetingId}?error=delete`);
  }

  redirect("/meetings?status=deleted");
}
