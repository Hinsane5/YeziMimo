import { buildMeetingMarkdown, buildMeetingText, type MeetingExportData } from "@/lib/meetings/export";
import { buildMeetingDocx, buildMeetingPdf } from "@/lib/meetings/export-documents";
import { isMeetingNotesDraft } from "@/lib/meetings/notes";
import { parseSpeakerSegments } from "@/lib/meetings/speaker-segments";
import { isMeetingId } from "@/lib/meetings/validation";

type ExportUser = { id: string };
type ExportMeeting = {
  title: string;
  meeting_date: string;
  notes_json: unknown;
  raw_transcript?: string | null;
  edited_transcript?: string | null;
  raw_speaker_segments?: unknown;
  edited_speaker_segments?: unknown;
};

type ExportFormat = "markdown" | "text" | "pdf" | "docx";
type ExportExtension = "md" | "txt" | "pdf" | "docx";

type FormatSpec = {
  contentType: string;
  extension: ExportExtension;
  build: (data: MeetingExportData) => string | Uint8Array;
};

const EXPORT_FORMATS: Record<ExportFormat, FormatSpec> = {
  markdown: {
    contentType: "text/markdown; charset=utf-8",
    extension: "md",
    build: buildMeetingMarkdown,
  },
  text: {
    contentType: "text/plain; charset=utf-8",
    extension: "txt",
    build: buildMeetingText,
  },
  pdf: {
    contentType: "application/pdf",
    extension: "pdf",
    build: buildMeetingPdf,
  },
  docx: {
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: "docx",
    build: buildMeetingDocx,
  },
};

function isExportFormat(value: string | null): value is ExportFormat {
  return value !== null && Object.hasOwn(EXPORT_FORMATS, value);
}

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

function makeFilename(title: string, extension: ExportExtension) {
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
    if (!isMeetingId(meetingId) || !isExportFormat(format)) {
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
      const transcript = data.edited_transcript ?? data.raw_transcript ?? null;
      const exportData = {
        title: data.title,
        meetingDate: data.meeting_date,
        notes: data.notes_json,
        transcript,
        speakerSegments,
      };

      const spec = EXPORT_FORMATS[format];
      const body = spec.build(exportData);

      return new Response(body as BodyInit, {
        headers: {
          "Content-Type": spec.contentType,
          "Content-Disposition": makeFilename(data.title, spec.extension),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return new Response("Export unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
  };
}
