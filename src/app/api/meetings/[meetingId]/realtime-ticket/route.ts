import { getVerifiedUser } from "@/lib/auth";
import { getMeetingForOwner as lookupMeetingForOwner } from "@/lib/meetings/queries";
import { createRealtimeTicketHandler } from "@/lib/realtime/ticket-route";
import { DEFAULT_REALTIME_WS_URL } from "@/lib/realtime/ticket";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RealtimeTicketRouteContext = {
  params: Promise<{ meetingId: string }>;
};

export async function POST(_request: Request, { params }: RealtimeTicketRouteContext) {
  const { meetingId } = await params;
  const handler = createRealtimeTicketHandler({
    getVerifiedUser,
    async getMeetingForOwner(id, ownerId) {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await lookupMeetingForOwner(supabase, id, ownerId);
      return { data: data ? { id: data.id } : null, error: Boolean(error) };
    },
    ticketSecret:
      process.env.REALTIME_TICKET_SECRET?.trim() || process.env.QWEN_ASR_SERVICE_TOKEN?.trim(),
    wsUrl: process.env.NEXT_PUBLIC_REALTIME_WS_URL || DEFAULT_REALTIME_WS_URL,
  });

  return handler(meetingId);
}
