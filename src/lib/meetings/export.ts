import type { MeetingNotesDraft } from "@/lib/meetings/notes";
import { formatSegmentTimestamp, formatSpeakerSegmentsAsText, type SpeakerSegment } from "@/lib/meetings/speaker-segments";

export const DRAFT_EXPORT_NOTICE = "Draf — periksa sebelum digunakan.";

export type MeetingExportData = {
  title: string;
  meetingDate: string;
  notes: MeetingNotesDraft;
  transcript?: string | null;
  speakerSegments?: SpeakerSegment[] | null;
};

export function formatMeetingDateLabel(date: string) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isNaN(parsed.valueOf())
    ? date
    : parsed.toLocaleDateString("id-ID", { dateStyle: "long", timeZone: "UTC" });
}

export function formatActionItemLabel(item: MeetingNotesDraft["action_items"][number]) {
  return `${item.task} (Penanggung jawab: ${item.owner || "Belum disebut"}; Tenggat: ${item.due_date || "Belum disebut"})`;
}

const dateLabel = formatMeetingDateLabel;
const actionItemLabel = formatActionItemLabel;

export function buildMeetingMarkdown({ title, meetingDate, notes, speakerSegments }: MeetingExportData) {
  const decisions = notes.decisions.length
    ? notes.decisions.map((item) => `- ${item.decision}\n  - Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "- Belum ada keputusan yang dicatat.";
  const actionItems = notes.action_items.length
    ? notes.action_items.map((item) => `- ${actionItemLabel(item)}\n  - Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "- Belum ada tindak lanjut yang dicatat.";

  const lines = [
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
  ];

  if (speakerSegments && speakerSegments.length > 0) {
    lines.push(
      "## Transkrip per pembicara",
      ...speakerSegments.map(
        (segment) =>
          `- [${formatSegmentTimestamp(segment.start_sec)}–${formatSegmentTimestamp(segment.end_sec)}] **${segment.speaker}**: ${segment.text}`,
      ),
      "",
    );
  }

  return lines.join("\n");
}

export function buildMeetingText({ title, meetingDate, notes, speakerSegments }: MeetingExportData) {
  const decisions = notes.decisions.length
    ? notes.decisions.map((item, index) => `${index + 1}. ${item.decision}\n   Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "Belum ada keputusan yang dicatat.";
  const actionItems = notes.action_items.length
    ? notes.action_items.map((item, index) => `${index + 1}. ${actionItemLabel(item)}\n   Bukti transkrip: ${item.evidence_text}`).join("\n")
    : "Belum ada tindak lanjut yang dicatat.";

  const lines = [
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
  ];

  if (speakerSegments && speakerSegments.length > 0) {
    lines.push("TRANSKRIP PER PEMBICARA", formatSpeakerSegmentsAsText(speakerSegments), "");
  }

  return lines.join("\n");
}
