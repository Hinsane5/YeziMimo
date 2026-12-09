import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_REALTIME_WS_URL = "ws://127.0.0.1:8766/ws";
export const DEFAULT_TICKET_TTL_SECONDS = 60;

export type RealtimeTicketPayload = {
  userId: string;
  meetingId: string;
  exp: number;
};

export type VerifyRealtimeTicketResult =
  | { ok: true; payload: RealtimeTicketPayload }
  | { ok: false; reason: "malformed" | "invalid_signature" | "expired" };

function signSegment(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

export function createRealtimeTicket(input: {
  userId: string;
  meetingId: string;
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
}): string {
  if (!input.secret.trim()) {
    throw new Error("realtime_ticket_secret_missing");
  }
  const nowMs = input.nowMs ?? Date.now();
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_TICKET_TTL_SECONDS;
  const payload: RealtimeTicketPayload = {
    userId: input.userId,
    meetingId: input.meetingId,
    exp: nowMs + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encoded, input.secret);
  return `${encoded}.${signature}`;
}

export function verifyRealtimeTicket(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): VerifyRealtimeTicketResult {
  if (!token || !secret.trim()) {
    return { ok: false, reason: "malformed" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed" };
  }
  const [encoded, signature] = parts;
  const expected = signSegment(encoded, secret);
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: "invalid_signature" };
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("userId" in parsed) ||
      typeof parsed.userId !== "string" ||
      !parsed.userId.trim() ||
      !("meetingId" in parsed) ||
      typeof parsed.meetingId !== "string" ||
      !parsed.meetingId.trim() ||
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
        userId: parsed.userId,
        meetingId: parsed.meetingId,
        exp: parsed.exp,
      },
    };
  } catch {
    return { ok: false, reason: "malformed" };
  }
}

export function normalizeRealtimeWsUrl(value: string): string {
  const url = new URL(value);
  const localHosts = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
  if (
    url.protocol !== "ws:" ||
    !localHosts.has(url.hostname) ||
    url.pathname !== "/ws" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("realtime_ws_url_invalid");
  }
  return url.toString();
}
