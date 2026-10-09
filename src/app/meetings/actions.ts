"use server";

import { redirect } from "next/navigation";
import { requireVerifiedUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMeetingId, validateCreateMeetingInput } from "@/lib/meetings/validation";
import { createMeetingForOwner, deleteMeetingForOwner } from "@/lib/meetings/queries";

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
    const { data, error } = await createMeetingForOwner(
      supabase,
      user.id,
      input.value.title,
      input.value.meetingDate,
    );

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
    const { data, error } = await deleteMeetingForOwner(supabase, meetingId, user.id);

    deleted = !error && Boolean(data);
  } catch {
    redirect(`/meetings/${meetingId}?error=delete`);
  }

  if (!deleted) {
    redirect(`/meetings/${meetingId}?error=delete`);
  }

  redirect("/meetings?status=deleted");
}

export async function retryMeetingSummary(formData: FormData) {
  await requireVerifiedUser();
  const meetingId = readTextField(formData, "meetingId");

  if (!isMeetingId(meetingId)) {
    redirect("/meetings?error=not-found");
  }

  let retried = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("retry_meeting_summary", {
      p_meeting_id: meetingId,
    });
    retried = !error && data === true;
  } catch {
    redirect(`/meetings/${meetingId}?error=retry-summary`);
  }

  if (!retried) {
    redirect(`/meetings/${meetingId}?error=retry-summary`);
  }

  redirect(`/meetings/${meetingId}`);
}
