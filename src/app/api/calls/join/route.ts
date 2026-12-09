import { createGuestCallTicketHandler } from "@/lib/calls/route-handlers";

function getCallTicketSecret(): string | undefined {
  return (
    process.env.CALL_TICKET_SECRET?.trim() ||
    process.env.REALTIME_TICKET_SECRET?.trim() ||
    process.env.QWEN_ASR_SERVICE_TOKEN?.trim()
  );
}

export async function POST(request: Request) {
  let body: { inviteToken?: string; displayName?: string } = {};
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed === "object" && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      body = {
        inviteToken: typeof record.inviteToken === "string" ? record.inviteToken : undefined,
        displayName: typeof record.displayName === "string" ? record.displayName : undefined,
      };
    }
  } catch {
    return Response.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  }

  const handler = createGuestCallTicketHandler({
    ticketSecret: getCallTicketSecret(),
    wsUrl: process.env.CALL_WS_URL,
  });

  return handler(body);
}
