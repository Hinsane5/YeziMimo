import { buildMeetingMarkdown, buildMeetingText } from "@/lib/meetings/export";
import { isMeetingNotesDraft } from "@/lib/meetings/notes";
import { parseSpeakerSegments } from "@/lib/meetings/speaker-segments";
import { isMeetingId } from "@/lib/meetings/validation";

type ExportUser = { id: string };
type ExportMeeting = {
  title: string;
  meeting_date: string;
  notes_json: unknown;
  raw_speaker_segments?: unknown;
  edited_speaker_segments?: unknown;
};

export type MeetingExportDependencies = {
  getVerifiedUser: () => Promise<ExportUser | null>;
  getMeetingForOwner: (meetingId: string, ownerId: string) => Promise<{
    data: ExportMeeting | null;
    error: boolean;
  }>;
};

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}

function makeFilename(title: string, extension: "md" | "txt") {
  const encoded = encodeURIComponent(`${title}.${extension}`).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="notulen.${extension}"; filename*=UTF-8''${encoded}`;
}

export function createMeetingExportHandler(dependencies: MeetingExportDependencies) {
  return async function GET(request: Request, meetingId: string) {
    const user = await dependencies.getVerifiedUser();
    if (!user) {
      return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "private, no-store" } });
    }

    const format = new URL(request.url).searchParams.get("format");
    if (!isMeetingId(meetingId) || (format !== "markdown" && format !== "text")) {
      return notFound();
    }

    try {
      const { data, error } = await dependencies.getMeetingForOwner(meetingId, user.id);
      if (error || !data || !isMeetingNotesDraft(data.notes_json)) {
        return notFound();
      }

      const speakerSegments =
        parseSpeakerSegments(data.edited_speaker_segments) ??
        parseSpeakerSegments(data.raw_speaker_segments);
      const exportData = {
        title: data.title,
        meetingDate: data.meeting_date,
        notes: data.notes_json,
        speakerSegments,
      };
      const extension = format === "markdown" ? "md" : "txt";
      const body = format === "markdown" ? buildMeetingMarkdown(exportData) : buildMeetingText(exportData);
      return new Response(body, {
        headers: {
          "Content-Type": format === "markdown" ? "text/markdown; charset=utf-8" : "text/plain; charset=utf-8",
          "Content-Disposition": makeFilename(data.title, extension),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return new Response("Export unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
  };
}
