"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireVerifiedUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMeetingId, validateCreateMeetingInput } from "@/lib/meetings/validation";
import { createMeetingForOwner, deleteMeetingForOwner, getMeetingForOwner } from "@/lib/meetings/queries";
import { deleteMeetingCompletely } from "@/lib/meetings/deletion";
import { parseEditableMeetingNotes, validateEditedTranscript } from "@/lib/meetings/editing";
import type { MeetingEditActionState } from "@/lib/meetings/action-state";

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

  let deletionResult: "deleted" | "failed" = "failed";

  try {
    const supabase = await createSupabaseServerClient();
    deletionResult = await deleteMeetingCompletely({
      async getMeeting(ownerId, id) {
        const { data, error } = await getMeetingForOwner(supabase, id, ownerId);
        return { audioPath: data?.audio_path ?? null, error: Boolean(error), found: Boolean(data) };
      },
      async removeAudio(path) {
        const { error } = await supabase.storage.from("meeting-audio").remove([path]);
        if (!error) return { error: false };
        const storageError = error as typeof error & { code?: string; status?: number; statusCode?: string };
        const isMissing = storageError.status === 404 || storageError.statusCode === "404" ||
          storageError.code === "NoSuchKey" || storageError.code === "not_found";
        return { error: !isMissing };
      },
      async deleteMeeting(ownerId, id) {
        const { error } = await deleteMeetingForOwner(supabase, id, ownerId);
        return { error: Boolean(error) };
      },
    }, user.id, meetingId);
  } catch {
    redirect(`/meetings/${meetingId}?error=delete`);
  }

  if (deletionResult !== "deleted") {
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

export async function retryMeetingTranscription(formData: FormData) {
  await requireVerifiedUser();
  const meetingId = readTextField(formData, "meetingId");

  if (!isMeetingId(meetingId)) {
    redirect("/meetings?error=not-found");
  }

  let retried = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("retry_meeting_transcription", {
      p_meeting_id: meetingId,
    });
    retried = !error && data === true;
  } catch {
    redirect(`/meetings/${meetingId}?error=retry-transcription`);
  }

  if (!retried) {
    redirect(`/meetings/${meetingId}?error=retry-transcription`);
  }

  redirect(`/meetings/${meetingId}`);
}

export async function saveMeetingEdits(_previousState: MeetingEditActionState, formData: FormData): Promise<MeetingEditActionState> {
  await requireVerifiedUser();
  const meetingId = readTextField(formData, "meetingId");
  const editType = readTextField(formData, "editType");

  if (!isMeetingId(meetingId)) {
    return { ok: false, message: "Rapat tidak ditemukan. Muat ulang halaman sebelum menyimpan." };
  }

  const transcriptEdit = editType === "transcript";
  const notesEdit = editType === "notes";
  if (!transcriptEdit && !notesEdit) {
    return { ok: false, message: "Perubahan belum dapat disimpan. Muat ulang halaman dan coba lagi." };
  }

  let editedTranscript: string | null = null;
  let notesJson: object | null = null;

  if (transcriptEdit) {
    editedTranscript = readTextField(formData, "editedTranscript");
    if (!validateEditedTranscript(editedTranscript)) {
      return { ok: false, message: "Transkrip terlalu panjang untuk disimpan." };
    }
  } else {
    const parsedNotes = parseEditableMeetingNotes(readTextField(formData, "notesJson"));
    if (!parsedNotes.ok) {
      return {
        ok: false,
        message: parsedNotes.reason === "too_large"
          ? "Sebagian isi notulen terlalu panjang untuk disimpan."
          : "Lengkapi ringkasan dan bukti transkrip pada setiap keputusan atau tindak lanjut.",
      };
    }
    notesJson = parsedNotes.value;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("save_meeting_edits", {
      p_meeting_id: meetingId,
      p_update_transcript: transcriptEdit,
      p_edited_transcript: editedTranscript,
      p_update_notes: notesEdit,
      p_notes_json: notesJson,
    });

    if (error || data !== true) {
      return { ok: false, message: "Perubahan belum tersimpan. Periksa akses dan koneksi, lalu coba lagi." };
    }

    revalidatePath(`/meetings/${meetingId}`);
    return { ok: true, message: "Perubahan tersimpan." };
  } catch {
    return { ok: false, message: "Perubahan belum tersimpan. Periksa koneksi dan coba lagi." };
  }
}
