import { getVerifiedUser } from "@/lib/auth";
import { buildMeetingMarkdown, buildMeetingText } from "@/lib/meetings/export";
import { isMeetingNotesDraft } from "@/lib/meetings/notes";
import { getMeetingForOwner } from "@/lib/meetings/queries";
import { isMeetingId } from "@/lib/meetings/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ExportRouteContext = {
  params: Promise<{ meetingId: string }>;
};

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}

function makeFilename(title: string, extension: "md" | "txt") {
  const encoded = encodeURIComponent(`${title}.${extension}`).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="notulen.${extension}"; filename*=UTF-8''${encoded}`;
}

export async function GET(request: Request, { params }: ExportRouteContext) {
  const user = await getVerifiedUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "private, no-store" } });
  }

  const { meetingId } = await params;
  const format = new URL(request.url).searchParams.get("format");
  if (!isMeetingId(meetingId) || (format !== "markdown" && format !== "text")) {
    return notFound();
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await getMeetingForOwner(supabase, meetingId, user.id);
    if (error || !data || !isMeetingNotesDraft(data.notes_json)) {
      return notFound();
    }

    const exportData = { title: data.title, meetingDate: data.meeting_date, notes: data.notes_json };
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
}
