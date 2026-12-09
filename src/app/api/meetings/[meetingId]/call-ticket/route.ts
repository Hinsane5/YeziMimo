import { getVerifiedUser } from "@/lib/auth";
import {
  createHostCallTicketHandler,
  createRevokeCallInviteHandler,
} from "@/lib/calls/route-handlers";
import { getMeetingForOwner } from "@/lib/meetings/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ meetingId: string }>;
};

function getCallTicketSecret(): string | undefined {
  return (
    process.env.CALL_TICKET_SECRET?.trim() ||
    process.env.REALTIME_TICKET_SECRET?.trim() ||
    process.env.QWEN_ASR_SERVICE_TOKEN?.trim()
  );
}

function createDeps() {
  return {
    getVerifiedUser: async () => {
      const user = await getVerifiedUser();
      return user ? { id: user.id, email: user.email } : null;
    },
    getMeetingForOwner: async (id: string, ownerId: string) => {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await getMeetingForOwner(supabase, id, ownerId);
      return { data: data ? { id: data.id } : null, error: Boolean(error) };
    },
    ticketSecret: getCallTicketSecret(),
    wsUrl: process.env.CALL_WS_URL,
  };
}

export async function POST(request: Request, context: RouteContext) {
  const { meetingId } = await context.params;
  let body: { displayName?: string } | undefined;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed === "object" && parsed !== null && "displayName" in parsed) {
      const rawName = (parsed as { displayName?: unknown }).displayName;
      if (typeof rawName === "string") {
        body = { displayName: rawName };
      }
    }
  } catch {
    // Optional JSON body
  }

  const handler = createHostCallTicketHandler(createDeps());
  return handler(meetingId, body);
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { meetingId } = await context.params;
  const handler = createRevokeCallInviteHandler(createDeps());
  return handler(meetingId);
}
