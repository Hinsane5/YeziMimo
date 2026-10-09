import { isMeetingNotesDraft, type MeetingNotesDraft } from "@/lib/meetings/notes";

export const MAX_EDITED_TRANSCRIPT_LENGTH = 500_000;
const MAX_NOTES_JSON_LENGTH = 250_000;
const MAX_NOTES_ITEMS = 100;
const MAX_NOTES_FIELD_LENGTH = 20_000;

export type MeetingEditsValidation =
  | { ok: true; value: MeetingNotesDraft }
  | { ok: false; reason: "invalid" | "too_large" };

export function parseEditableMeetingNotes(value: string): MeetingEditsValidation {
  if (value.length > MAX_NOTES_JSON_LENGTH) {
    return { ok: false, reason: "too_large" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  if (!isMeetingNotesDraft(parsed) || parsed.decisions.length > MAX_NOTES_ITEMS || parsed.action_items.length > MAX_NOTES_ITEMS) {
    return { ok: false, reason: "invalid" };
  }

  const allFields = [
    parsed.summary,
    ...parsed.decisions.flatMap((item) => [item.decision, item.evidence_text]),
    ...parsed.action_items.flatMap((item) => [item.task, item.owner, item.due_date, item.evidence_text]),
  ];
  if (allFields.some((field) => field.length > MAX_NOTES_FIELD_LENGTH)) {
    return { ok: false, reason: "too_large" };
  }

  if (
    !parsed.summary.trim() ||
    parsed.decisions.some((item) => !item.decision.trim() || !item.evidence_text.trim()) ||
    parsed.action_items.some((item) => !item.task.trim() || !item.evidence_text.trim())
  ) {
    return { ok: false, reason: "invalid" };
  }

  return {
    ok: true,
    value: {
      summary: parsed.summary.trim(),
      decisions: parsed.decisions.map((item) => ({
        decision: item.decision.trim(),
        evidence_text: item.evidence_text.trim(),
      })),
      action_items: parsed.action_items.map((item) => ({
        task: item.task.trim(),
        owner: item.owner.trim(),
        due_date: item.due_date.trim(),
        evidence_text: item.evidence_text.trim(),
      })),
    },
  };
}

export function validateEditedTranscript(value: string) {
  return value.length <= MAX_EDITED_TRANSCRIPT_LENGTH;
}
