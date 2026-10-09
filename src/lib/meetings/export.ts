import type { MeetingNotesDraft } from "@/lib/meetings/notes";

export type MeetingExportData = {
  title: string;
  meetingDate: string;
  notes: MeetingNotesDraft;
};

function dateLabel(date: string) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isNaN(parsed.valueOf())
    ? date
    : parsed.toLocaleDateString("id-ID", { dateStyle: "long", timeZone: "UTC" });
}

function actionItemLabel(item: MeetingNotesDraft["action_items"][number]) {
  return `${item.task} (Penanggung jawab: ${item.owner || "Belum disebut"}; Tenggat: ${item.due_date || "Belum disebut"})`;
}

export function buildMeetingMarkdown({ title, meetingDate, notes }: MeetingExportData) {
  const decisions = notes.decisions.length
    ? notes.decisions.map((item) => `- ${item.decision}\n  - Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "- Belum ada keputusan yang dicatat.";
  const actionItems = notes.action_items.length
    ? notes.action_items.map((item) => `- ${actionItemLabel(item)}\n  - Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "- Belum ada tindak lanjut yang dicatat.";

  return [
    `# ${title}`,
    "",
    `Tanggal: ${dateLabel(meetingDate)}`,
    "",
    "## Ringkasan",
    notes.summary,
    "",
    "## Keputusan",
    decisions,
    "",
    "## Tindak lanjut",
    actionItems,
    "",
  ].join("\n");
}

export function buildMeetingText({ title, meetingDate, notes }: MeetingExportData) {
  const decisions = notes.decisions.length
    ? notes.decisions.map((item, index) => `${index + 1}. ${item.decision}\n   Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "Belum ada keputusan yang dicatat.";
  const actionItems = notes.action_items.length
    ? notes.action_items.map((item, index) => `${index + 1}. ${actionItemLabel(item)}\n   Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "Belum ada tindak lanjut yang dicatat.";

  return [
    title,
    `Tanggal: ${dateLabel(meetingDate)}`,
    "",
    "RINGKASAN",
    notes.summary,
    "",
    "KEPUTUSAN",
    decisions,
    "",
    "TINDAK LANJUT",
    actionItems,
    "",
  ].join("\n");
}
