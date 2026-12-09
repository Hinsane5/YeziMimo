import { isMeetingId } from "../meetings/validation";
import {
  createRealtimeTicket,
  DEFAULT_REALTIME_WS_URL,
  DEFAULT_TICKET_TTL_SECONDS,
  normalizeRealtimeWsUrl,
} from "./ticket";

export type RealtimeTicketRouteDeps = {
  getVerifiedUser: () => Promise<{ id: string } | null>;
  getMeetingForOwner: (
    meetingId: string,
    ownerId: string,
  ) => Promise<{ data: { id: string } | null; error: boolean }>;
  ticketSecret?: string;
  wsUrl?: string;
};

export function createRealtimeTicketHandler(deps: RealtimeTicketRouteDeps) {
  return async function handleRealtimeTicket(meetingId: string): Promise<Response> {
    const user = await deps.getVerifiedUser();
    if (!user) {
      return Response.json({ error: "Sesi tidak valid." }, { status: 401 });
    }

    if (!isMeetingId(meetingId)) {
      return Response.json({ error: "ID rapat tidak valid." }, { status: 400 });
    }

    const secret = deps.ticketSecret?.trim();
    if (!secret) {
      return Response.json(
        { error: "Transkripsi langsung belum dikonfigurasi pada server." },
        { status: 503 },
      );
    }

    let wsUrl: string;
    try {
      wsUrl = normalizeRealtimeWsUrl(deps.wsUrl?.trim() || DEFAULT_REALTIME_WS_URL);
    } catch {
      return Response.json(
        { error: "Konfigurasi gateway transkripsi langsung tidak valid." },
        { status: 503 },
      );
    }

    const { data, error } = await deps.getMeetingForOwner(meetingId, user.id);
    if (error) {
      return Response.json({ error: "Gagal memeriksa kepemilikan rapat." }, { status: 500 });
    }
    if (!data) {
      return Response.json({ error: "Rapat tidak ditemukan." }, { status: 404 });
    }

    const nowMs = Date.now();
    const ticket = createRealtimeTicket({
      userId: user.id,
      meetingId,
      secret,
      ttlSeconds: DEFAULT_TICKET_TTL_SECONDS,
      nowMs,
    });

    return Response.json(
      {
        ticket,
        wsUrl,
        expiresAt: new Date(nowMs + DEFAULT_TICKET_TTL_SECONDS * 1000).toISOString(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}
