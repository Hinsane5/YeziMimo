export const MAX_MEETING_TITLE_LENGTH = 160;

export type CreateMeetingInput = {
  title: string;
  meetingDate: string;
};

export type CreateMeetingValidation =
  | { ok: true; value: CreateMeetingInput }
  | { ok: false; field: "title" | "meetingDate" };

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateCreateMeetingInput(title: string, meetingDate: string): CreateMeetingValidation {
  const normalizedTitle = title.trim();

  if (normalizedTitle.length === 0 || normalizedTitle.length > MAX_MEETING_TITLE_LENGTH) {
    return { ok: false, field: "title" };
  }

  if (!isCalendarDate(meetingDate)) {
    return { ok: false, field: "meetingDate" };
  }

  return { ok: true, value: { title: normalizedTitle, meetingDate } };
}

export function isMeetingId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const MEETING_STATUS_LABELS: Record<string, string> = {
  queued: "Menunggu",
  transcribing: "Mentranskripsikan",
  summarizing: "Menyusun draf",
  ready: "Siap ditinjau",
  failed: "Perlu dicoba lagi",
};

export function getMeetingStatusLabel(
  status: string,
  errorCode: string | null = null,
  transcriptOnly = false,
) {
  if (status === "ready" && transcriptOnly) return "Transkrip siap ditinjau";
  if (status === "failed" && errorCode === "transcription_failed") return "Transkripsi gagal";
  if (status === "failed" && errorCode === "summary_failed") return "Draf notulen gagal";
  return MEETING_STATUS_LABELS[status] ?? "Status tidak dikenal";
}

export function getMeetingStatusMessage(
  status: string,
  errorCode: string | null = null,
  transcriptOnly = false,
) {
  if (status === "queued") return "Audio tersimpan privat dan menunggu worker.";
  if (status === "transcribing") return "Audio sedang ditranskripsikan. Status tersimpan dan tetap terlihat setelah halaman dimuat ulang.";
  if (status === "summarizing") return "Transkrip selesai. Worker sedang menyusun draf notulen yang perlu diperiksa.";
  if (status === "ready" && transcriptOnly) return "Transkrip siap ditinjau dan dapat disunting.";
  if (status === "ready") return "Hasil pemrosesan siap ditinjau dan disunting.";
  if (status === "failed" && errorCode === "transcription_failed") {
    return "Transkripsi gagal setelah beberapa percobaan. Audio tetap tersimpan; Anda dapat mencoba transkripsi lagi.";
  }
  if (status === "failed" && errorCode === "summary_failed") {
    return "Draf notulen belum berhasil dibuat. Transkrip tetap tersimpan; Anda dapat mencoba membuat draf lagi.";
  }
  if (status === "failed") return "Pemrosesan belum berhasil. Audio tetap tersimpan dan status kegagalan dapat ditinjau.";
  return "Status pemrosesan belum tersedia.";
}

export function shouldShowMeetingNotes(notesJson: unknown, errorCode: string | null, transcriptOnly = false) {
  if (transcriptOnly) return false;
  return (notesJson !== null && notesJson !== undefined) || errorCode === "summary_failed";
}
