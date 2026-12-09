import { randomUUID } from "node:crypto";
import { isMeetingId } from "../meetings/validation";
import {
  createCallInviteToken,
  createCallTicket,
  DEFAULT_CALL_INVITE_TTL_SECONDS,
  DEFAULT_CALL_TICKET_TTL_SECONDS,
  DEFAULT_CALL_WS_URL,
  DEFAULT_MAX_CALL_PARTICIPANTS,
  defaultInviteVersionStore,
  type InviteVersionStore,
  normalizeCallWsUrl,
  sanitizeDisplayName,
  verifyCallInviteToken,
} from "./ticket";

export type HostCallTicketRouteDeps = {
  getVerifiedUser: () => Promise<{ id: string; email?: string | null } | null>;
  getMeetingForOwner: (
    meetingId: string,
    ownerId: string,
  ) => Promise<{ data: { id: string } | null; error: boolean }>;
  ticketSecret?: string;
  wsUrl?: string;
  inviteStore?: InviteVersionStore;
  maxParticipants?: number;
};

export function createHostCallTicketHandler(deps: HostCallTicketRouteDeps) {
  const inviteStore = deps.inviteStore ?? defaultInviteVersionStore;
  const maxParticipants = deps.maxParticipants ?? DEFAULT_MAX_CALL_PARTICIPANTS;

  return async function handleHostCallTicket(
    meetingId: string,
    body?: { displayName?: string },
  ): Promise<Response> {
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
        { error: "Layanan panggilan dalam aplikasi belum dikonfigurasi pada server." },
        { status: 503 },
      );
    }

    let wsUrl: string;
    try {
      wsUrl = normalizeCallWsUrl(deps.wsUrl?.trim() || DEFAULT_CALL_WS_URL);
    } catch {
      return Response.json(
        { error: "Konfigurasi server signaling panggilan tidak valid." },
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
    const participantId = `host-${user.id}`;
    const displayName =
      sanitizeDisplayName(body?.displayName ?? "") ||
      sanitizeDisplayName(user.email?.split("@")[0] ?? "") ||
      "Host Rapat";
    const inviteVersion = inviteStore.getVersion(meetingId);

    const ticket = createCallTicket({
      meetingId,
      participantId,
      displayName,
      role: "host",
      secret,
      ttlSeconds: DEFAULT_CALL_TICKET_TTL_SECONDS,
      nowMs,
    });

    const inviteToken = createCallInviteToken({
      meetingId,
      inviteVersion,
      secret,
      ttlSeconds: DEFAULT_CALL_INVITE_TTL_SECONDS,
      nowMs,
    });

    return Response.json(
      {
        ticket,
        wsUrl,
        meetingId,
        participantId,
        displayName,
        role: "host" as const,
        inviteToken,
        inviteUrlPath: `/calls/join?invite=${encodeURIComponent(inviteToken)}`,
        maxParticipants,
        expiresAt: new Date(nowMs + DEFAULT_CALL_TICKET_TTL_SECONDS * 1000).toISOString(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}

export function createRevokeCallInviteHandler(deps: HostCallTicketRouteDeps) {
  const inviteStore = deps.inviteStore ?? defaultInviteVersionStore;

  return async function handleRevokeCallInvite(meetingId: string): Promise<Response> {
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
        { error: "Layanan panggilan dalam aplikasi belum dikonfigurasi pada server." },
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

    const nextVersion = inviteStore.revoke(meetingId);
    const nowMs = Date.now();
    const inviteToken = createCallInviteToken({
      meetingId,
      inviteVersion: nextVersion,
      secret,
      ttlSeconds: DEFAULT_CALL_INVITE_TTL_SECONDS,
      nowMs,
    });

    return Response.json(
      {
        revoked: true,
        inviteVersion: nextVersion,
        inviteToken,
        inviteUrlPath: `/calls/join?invite=${encodeURIComponent(inviteToken)}`,
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}

export type GuestCallTicketRouteDeps = {
  ticketSecret?: string;
  wsUrl?: string;
  inviteStore?: InviteVersionStore;
  maxParticipants?: number;
};

export function createGuestCallTicketHandler(deps: GuestCallTicketRouteDeps) {
  const inviteStore = deps.inviteStore ?? defaultInviteVersionStore;
  const maxParticipants = deps.maxParticipants ?? DEFAULT_MAX_CALL_PARTICIPANTS;

  return async function handleGuestCallTicket(body: {
    inviteToken?: string;
    displayName?: string;
  }): Promise<Response> {
    const secret = deps.ticketSecret?.trim();
    if (!secret) {
      return Response.json(
        { error: "Layanan panggilan dalam aplikasi belum dikonfigurasi pada server." },
        { status: 503 },
      );
    }

    let wsUrl: string;
    try {
      wsUrl = normalizeCallWsUrl(deps.wsUrl?.trim() || DEFAULT_CALL_WS_URL);
    } catch {
      return Response.json(
        { error: "Konfigurasi server signaling panggilan tidak valid." },
        { status: 503 },
      );
    }

    const inviteToken = body.inviteToken?.trim() ?? "";
    const verified = verifyCallInviteToken(inviteToken, secret);
    if (!verified.ok) {
      const msg =
        verified.reason === "expired"
          ? "Tautan undangan sudah kedaluwarsa."
          : "Tautan undangan tidak valid.";
      return Response.json({ error: msg }, { status: 401 });
    }

    const currentVersion = inviteStore.getVersion(verified.payload.meetingId);
    if (verified.payload.inviteVersion !== currentVersion) {
      return Response.json(
        { error: "Tautan undangan sudah dicabut oleh pemilik rapat." },
        { status: 401 },
      );
    }

    const displayName = sanitizeDisplayName(body.displayName ?? "");
    if (!displayName) {
      return Response.json({ error: "Nama tampilan wajib diisi." }, { status: 400 });
    }

    const nowMs = Date.now();
    const participantId = `guest-${randomUUID()}`;
    const ticket = createCallTicket({
      meetingId: verified.payload.meetingId,
      participantId,
      displayName,
      role: "guest",
      secret,
      ttlSeconds: DEFAULT_CALL_TICKET_TTL_SECONDS,
      nowMs,
    });

    return Response.json(
      {
        ticket,
        wsUrl,
        meetingId: verified.payload.meetingId,
        participantId,
        displayName,
        role: "guest" as const,
        maxParticipants,
        expiresAt: new Date(nowMs + DEFAULT_CALL_TICKET_TTL_SECONDS * 1000).toISOString(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}
