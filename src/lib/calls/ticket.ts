import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const DEFAULT_CALL_WS_URL = "ws://127.0.0.1:8767/call";
export const DEFAULT_CALL_TICKET_TTL_SECONDS = 300;
export const DEFAULT_CALL_INVITE_TTL_SECONDS = 4 * 60 * 60;
export const DEFAULT_MAX_CALL_PARTICIPANTS = 6;
export const MAX_DISPLAY_NAME_LENGTH = 60;

export type CallRole = "host" | "guest";

export type CallTicketPayload = {
  meetingId: string;
  participantId: string;
  displayName: string;
  role: CallRole;
  exp: number;
};

export type VerifyCallTicketResult =
  | { ok: true; payload: CallTicketPayload }
  | { ok: false; reason: "malformed" | "invalid_signature" | "expired" };

export type CallInvitePayload = {
  meetingId: string;
  inviteVersion: number;
  exp: number;
};

export type VerifyCallInviteResult =
  | { ok: true; payload: CallInvitePayload }
  | { ok: false; reason: "malformed" | "invalid_signature" | "expired" };

function signSegment(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

function verifySignature(encoded: string, signature: string, secret: string): boolean {
  const expected = signSegment(encoded, secret);
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
}

export function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  return trimmed.slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function createCallTicket(input: {
  meetingId: string;
  participantId?: string;
  displayName: string;
  role: CallRole;
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
}): string {
  if (!input.secret.trim()) {
    throw new Error("call_ticket_secret_missing");
  }
  const displayName = sanitizeDisplayName(input.displayName);
  if (!displayName) {
    throw new Error("call_display_name_missing");
  }
  const nowMs = input.nowMs ?? Date.now();
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_CALL_TICKET_TTL_SECONDS;
  const payload: CallTicketPayload = {
    meetingId: input.meetingId,
    participantId: input.participantId?.trim() || randomUUID(),
    displayName,
    role: input.role,
    exp: nowMs + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encoded, input.secret);
  return `${encoded}.${signature}`;
}

export function verifyCallTicket(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): VerifyCallTicketResult {
  if (!token || !secret.trim()) {
    return { ok: false, reason: "malformed" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed" };
  }
  const [encoded, signature] = parts;
  if (!verifySignature(encoded, signature, secret)) {
    return { ok: false, reason: "invalid_signature" };
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("meetingId" in parsed) ||
      typeof parsed.meetingId !== "string" ||
      !parsed.meetingId.trim() ||
      !("participantId" in parsed) ||
      typeof parsed.participantId !== "string" ||
      !parsed.participantId.trim() ||
      !("displayName" in parsed) ||
      typeof parsed.displayName !== "string" ||
      !parsed.displayName.trim() ||
      !("role" in parsed) ||
      (parsed.role !== "host" && parsed.role !== "guest") ||
      !("exp" in parsed) ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp)
    ) {
      return { ok: false, reason: "malformed" };
    }
    if (nowMs > parsed.exp) {
      return { ok: false, reason: "expired" };
    }
    return {
      ok: true,
      payload: {
        meetingId: parsed.meetingId,
        participantId: parsed.participantId,
        displayName: parsed.displayName,
        role: parsed.role,
        exp: parsed.exp,
      },
    };
  } catch {
    return { ok: false, reason: "malformed" };
  }
}

export function createCallInviteToken(input: {
  meetingId: string;
  inviteVersion: number;
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
}): string {
  if (!input.secret.trim()) {
    throw new Error("call_ticket_secret_missing");
  }
  if (!Number.isInteger(input.inviteVersion) || input.inviteVersion < 1) {
    throw new Error("call_invite_version_invalid");
  }
  const nowMs = input.nowMs ?? Date.now();
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_CALL_INVITE_TTL_SECONDS;
  const payload: CallInvitePayload = {
    meetingId: input.meetingId,
    inviteVersion: input.inviteVersion,
    exp: nowMs + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encoded, input.secret);
  return `${encoded}.${signature}`;
}

export function verifyCallInviteToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): VerifyCallInviteResult {
  if (!token || !secret.trim()) {
    return { ok: false, reason: "malformed" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed" };
  }
  const [encoded, signature] = parts;
  if (!verifySignature(encoded, signature, secret)) {
    return { ok: false, reason: "invalid_signature" };
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("meetingId" in parsed) ||
      typeof parsed.meetingId !== "string" ||
      !parsed.meetingId.trim() ||
      !("inviteVersion" in parsed) ||
      typeof parsed.inviteVersion !== "number" ||
      !Number.isInteger(parsed.inviteVersion) ||
      parsed.inviteVersion < 1 ||
      !("exp" in parsed) ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp)
    ) {
      return { ok: false, reason: "malformed" };
    }
    if (nowMs > parsed.exp) {
      return { ok: false, reason: "expired" };
    }
    return {
      ok: true,
      payload: {
        meetingId: parsed.meetingId,
        inviteVersion: parsed.inviteVersion,
        exp: parsed.exp,
      },
    };
  } catch {
    return { ok: false, reason: "malformed" };
  }
}

export function normalizeCallWsUrl(value: string): string {
  const url = new URL(value);
  const localHosts = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
  const isLocalWs = url.protocol === "ws:" && localHosts.has(url.hostname);
  const isSecureWss = url.protocol === "wss:";
  if (
    (!isLocalWs && !isSecureWss) ||
    url.pathname !== "/call" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("call_ws_url_invalid");
  }
  return url.toString();
}

export type InviteVersionStore = {
  getVersion: (meetingId: string) => number;
  revoke: (meetingId: string) => number;
};

export function createInMemoryInviteVersionStore(): InviteVersionStore {
  const versions = new Map<string, number>();
  return {
    getVersion(meetingId: string): number {
      return versions.get(meetingId) ?? 1;
    },
    revoke(meetingId: string): number {
      const next = (versions.get(meetingId) ?? 1) + 1;
      versions.set(meetingId, next);
      return next;
    },
  };
}

export const defaultInviteVersionStore = createInMemoryInviteVersionStore();
