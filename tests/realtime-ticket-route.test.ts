import assert from "node:assert/strict";
import test from "node:test";
import { createRealtimeTicketHandler } from "../src/lib/realtime/ticket-route";
import { verifyRealtimeTicket } from "../src/lib/realtime/ticket";

const VALID_MEETING_ID = "11111111-1111-4111-8111-111111111111";
const SECRET = "test-realtime-secret-key-32-chars";

test("realtime ticket route returns 401 when unauthenticated", async () => {
  const handler = createRealtimeTicketHandler({
    getVerifiedUser: async () => null,
    getMeetingForOwner: async () => ({ data: { id: VALID_MEETING_ID }, error: false }),
    ticketSecret: SECRET,
    wsUrl: "ws://127.0.0.1:8766/ws",
  });

  const response = await handler(VALID_MEETING_ID);
  assert.equal(response.status, 401);
});

test("realtime ticket route returns 404 when meeting is not owned or invalid", async () => {
  const handler = createRealtimeTicketHandler({
    getVerifiedUser: async () => ({ id: "user-1" }),
    getMeetingForOwner: async () => ({ data: null, error: false }),
    ticketSecret: SECRET,
    wsUrl: "ws://127.0.0.1:8766/ws",
  });

  assert.equal((await handler("bad-id")).status, 400);
  assert.equal((await handler(VALID_MEETING_ID)).status, 404);
});

test("realtime ticket route returns 503 when secret is not configured", async () => {
  const handler = createRealtimeTicketHandler({
    getVerifiedUser: async () => ({ id: "user-1" }),
    getMeetingForOwner: async () => ({ data: { id: VALID_MEETING_ID }, error: false }),
    ticketSecret: "",
    wsUrl: "ws://127.0.0.1:8766/ws",
  });

  assert.equal((await handler(VALID_MEETING_ID)).status, 503);
});

test("realtime ticket route issues a valid signed ticket for the meeting owner", async () => {
  const handler = createRealtimeTicketHandler({
    getVerifiedUser: async () => ({ id: "user-1" }),
    getMeetingForOwner: async () => ({ data: { id: VALID_MEETING_ID }, error: false }),
    ticketSecret: SECRET,
    wsUrl: "ws://127.0.0.1:8766/ws",
  });

  const response = await handler(VALID_MEETING_ID);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { ticket: string; wsUrl: string };
  assert.equal(body.wsUrl, "ws://127.0.0.1:8766/ws");
  const verified = verifyRealtimeTicket(body.ticket, SECRET);
  assert.equal(verified.ok, true);
  if (verified.ok) {
    assert.equal(verified.payload.userId, "user-1");
    assert.equal(verified.payload.meetingId, VALID_MEETING_ID);
  }
});
