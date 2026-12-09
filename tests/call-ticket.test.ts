import assert from "node:assert/strict";
import test from "node:test";
import {
  createGuestCallTicketHandler,
  createHostCallTicketHandler,
  createRevokeCallInviteHandler,
} from "../src/lib/calls/route-handlers";
import {
  createCallInviteToken,
  createCallTicket,
  createInMemoryInviteVersionStore,
  normalizeCallWsUrl,
  verifyCallInviteToken,
  verifyCallTicket,
} from "../src/lib/calls/ticket";

const SECRET = "test-call-secret-key-0123456789";
const MEETING_ID = "11111111-1111-4111-8111-111111111111";

test("createCallTicket and verifyCallTicket round-trip and reject tampered/expired tokens", () => {
  const now = 1_700_000_000_000;
  const token = createCallTicket({
    meetingId: MEETING_ID,
    participantId: "host-user-1",
    displayName: "  Budi   Santoso ",
    role: "host",
    secret: SECRET,
    ttlSeconds: 60,
    nowMs: now,
  });

  const valid = verifyCallTicket(token, SECRET, now + 30_000);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.meetingId, MEETING_ID);
    assert.equal(valid.payload.participantId, "host-user-1");
    assert.equal(valid.payload.displayName, "Budi Santoso");
    assert.equal(valid.payload.role, "host");
  }

  const expired = verifyCallTicket(token, SECRET, now + 61_000);
  assert.deepEqual(expired, { ok: false, reason: "expired" });

  const tampered = verifyCallTicket(`${token}x`, SECRET, now + 10_000);
  assert.deepEqual(tampered, { ok: false, reason: "invalid_signature" });

  const wrongSecret = verifyCallTicket(token, "other-secret", now + 10_000);
  assert.deepEqual(wrongSecret, { ok: false, reason: "invalid_signature" });
});

test("createCallInviteToken and verifyCallInviteToken validate version and expiry", () => {
  const now = 1_700_000_000_000;
  const invite = createCallInviteToken({
    meetingId: MEETING_ID,
    inviteVersion: 2,
    secret: SECRET,
    ttlSeconds: 120,
    nowMs: now,
  });

  const valid = verifyCallInviteToken(invite, SECRET, now + 60_000);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.meetingId, MEETING_ID);
    assert.equal(valid.payload.inviteVersion, 2);
  }

  const expired = verifyCallInviteToken(invite, SECRET, now + 121_000);
  assert.deepEqual(expired, { ok: false, reason: "expired" });
});

test("normalizeCallWsUrl accepts loopback ws:// and wss:// on /call and rejects insecure remote ws://", () => {
  assert.equal(normalizeCallWsUrl("ws://127.0.0.1:8767/call"), "ws://127.0.0.1:8767/call");
  assert.equal(normalizeCallWsUrl("wss://calls.yezimimo.example/call"), "wss://calls.yezimimo.example/call");
  assert.throws(() => normalizeCallWsUrl("ws://example.com/call"));
  assert.throws(() => normalizeCallWsUrl("ws://127.0.0.1:8767/wrong"));
});

test("host ticket, guest join, and invite revocation flow", async () => {
  const inviteStore = createInMemoryInviteVersionStore();
  const baseDeps = {
    getVerifiedUser: async () => ({ id: "owner-1", email: "budi@example.com" }),
    getMeetingForOwner: async (id: string, ownerId: string) => ({
      data: id === MEETING_ID && ownerId === "owner-1" ? { id } : null,
      error: false,
    }),
    ticketSecret: SECRET,
    inviteStore,
  };

  const hostHandler = createHostCallTicketHandler(baseDeps);
  const revokeHandler = createRevokeCallInviteHandler(baseDeps);
  const guestHandler = createGuestCallTicketHandler({
    ticketSecret: SECRET,
    inviteStore,
  });

  // 1. Host gets ticket + inviteToken
  const hostRes = await hostHandler(MEETING_ID, { displayName: "Budi" });
  assert.equal(hostRes.status, 200);
  const hostData = (await hostRes.json()) as {
    ticket: string;
    inviteToken: string;
    role: string;
  };
  assert.equal(hostData.role, "host");
  assert.equal(verifyCallTicket(hostData.ticket, SECRET).ok, true);

  // 2. Guest joins using inviteToken
  const guestRes = await guestHandler({
    inviteToken: hostData.inviteToken,
    displayName: "Siti",
  });
  assert.equal(guestRes.status, 200);
  const guestData = (await guestRes.json()) as { ticket: string; role: string; displayName: string };
  assert.equal(guestData.role, "guest");
  assert.equal(guestData.displayName, "Siti");
  assert.equal(verifyCallTicket(guestData.ticket, SECRET).ok, true);

  // 3. Host revokes invite link
  const revokeRes = await revokeHandler(MEETING_ID);
  assert.equal(revokeRes.status, 200);
  const revokeData = (await revokeRes.json()) as {
    revoked: boolean;
    inviteVersion: number;
    inviteToken: string;
  };
  assert.equal(revokeData.revoked, true);
  assert.equal(revokeData.inviteVersion, 2);

  // 4. Old inviteToken is rejected
  const oldGuestRes = await guestHandler({
    inviteToken: hostData.inviteToken,
    displayName: "Tamu Lama",
  });
  assert.equal(oldGuestRes.status, 401);

  // 5. New inviteToken works
  const newGuestRes = await guestHandler({
    inviteToken: revokeData.inviteToken,
    displayName: "Tamu Baru",
  });
  assert.equal(newGuestRes.status, 200);
});
