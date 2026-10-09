import { getVerifiedUser } from "@/lib/auth";
import { createMeetingExportHandler } from "@/lib/meetings/export-route";
import { getMeetingForOwner as lookupMeetingForOwner } from "@/lib/meetings/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ExportRouteContext = {
  params: Promise<{ meetingId: string }>;
};

const handler = createMeetingExportHandler({
  getVerifiedUser,
  async getMeetingForOwner(meetingId, ownerId) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await lookupMeetingForOwner(supabase, meetingId, ownerId);
    return { data, error: Boolean(error) };
  },
});

export async function GET(request: Request, { params }: ExportRouteContext) {
  const { meetingId } = await params;
  return handler(request, meetingId);
}
