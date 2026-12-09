import assert from "node:assert/strict";
import test from "node:test";
import {
  createRealtimeTicket,
  normalizeRealtimeWsUrl,
  verifyRealtimeTicket,
} from "../src/lib/realtime/ticket";

const SECRET = "test-realtime-secret-key-32-chars";

test("createRealtimeTicket and verifyRealtimeTicket round-trip a valid ticket", () => {
  const nowMs = 1_700_000_000_000;
  const ticket = createRealtimeTicket({
    userId: "user-123",
    meetingId: "11111111-1111-4111-8111-111111111111",
    secret: SECRET,
    ttlSeconds: 60,
    nowMs,
  });

  const verified = verifyRealtimeTicket(ticket, SECRET, nowMs + 30_000);
  assert.deepEqual(verified, {
    ok: true,
    payload: {
      userId: "user-123",
      meetingId: "11111111-1111-4111-8111-111111111111",
      exp: nowMs + 60_000,
    },
  });
});

test("verifyRealtimeTicket rejects expired, tampered, or wrong-secret tickets", () => {
  const nowMs = 1_700_000_000_000;
  const ticket = createRealtimeTicket({
    userId: "user-123",
    meetingId: "11111111-1111-4111-8111-111111111111",
    secret: SECRET,
    ttlSeconds: 60,
    nowMs,
  });

  assert.equal(verifyRealtimeTicket(ticket, SECRET, nowMs + 60_001).ok, false);
  assert.equal(verifyRealtimeTicket(ticket, "wrong-secret", nowMs + 1_000).ok, false);
  assert.equal(verifyRealtimeTicket(`${ticket}x`, SECRET, nowMs + 1_000).ok, false);
  assert.equal(verifyRealtimeTicket("not-a-ticket", SECRET, nowMs + 1_000).ok, false);
});

test("normalizeRealtimeWsUrl allows loopback ws URLs and rejects remote hosts", () => {
  assert.equal(normalizeRealtimeWsUrl("ws://127.0.0.1:8766/ws"), "ws://127.0.0.1:8766/ws");
  assert.equal(normalizeRealtimeWsUrl("ws://localhost:8766/ws"), "ws://localhost:8766/ws");
  assert.throws(() => normalizeRealtimeWsUrl("ws://example.com:8766/ws"));
  assert.throws(() => normalizeRealtimeWsUrl("http://127.0.0.1:8766/ws"));
});
