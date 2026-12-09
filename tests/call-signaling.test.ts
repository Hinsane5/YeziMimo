import assert from "node:assert/strict";
import test from "node:test";
import { createCallSignalingServer } from "../src/lib/calls/signaling-server";
import { createCallTicket } from "../src/lib/calls/ticket";

const SECRET = "test-signaling-secret-key-0123456789";
const MEETING_ID = "22222222-2222-4222-8222-222222222222";

function connectWs(url: string): Promise<{
  ws: WebSocket;
  nextMessage: () => Promise<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue: Record<string, unknown>[] = [];
    const waiters: Array<(msg: Record<string, unknown>) => void> = [];

    ws.addEventListener("message", (event) => {
      const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
      const waiter = waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        queue.push(parsed);
      }
    });

    ws.addEventListener("open", () => {
      resolve({
        ws,
        nextMessage: () =>
          new Promise((res) => {
            const queued = queue.shift();
            if (queued) {
              res(queued);
            } else {
              waiters.push(res);
            }
          }),
      });
    });

    ws.addEventListener("error", (err) => reject(err));
  });
}

test("signaling server relays SDP offer/answer, enforces host-only recording_state, and enforces maxParticipants", async () => {
  const server = await createCallSignalingServer({
    ticketSecret: SECRET,
    maxParticipants: 2,
  });

  try {
    const hostTicket = createCallTicket({
      meetingId: MEETING_ID,
      participantId: "host-1",
      displayName: "Host",
      role: "host",
      secret: SECRET,
    });
    const guestTicket = createCallTicket({
      meetingId: MEETING_ID,
      participantId: "guest-1",
      displayName: "Tamu 1",
      role: "guest",
      secret: SECRET,
    });
    const extraGuestTicket = createCallTicket({
      meetingId: MEETING_ID,
      participantId: "guest-2",
      displayName: "Tamu 2",
      role: "guest",
      secret: SECRET,
    });

    // 1. Host connects
    const host = await connectWs(`${server.wsUrl}?ticket=${encodeURIComponent(hostTicket)}`);
    const hostState = await host.nextMessage();
    assert.equal(hostState.type, "room_state");
    assert.deepEqual(hostState.participants, []);
    assert.equal(hostState.recordingActive, false);

    // 2. Guest connects
    const guest = await connectWs(`${server.wsUrl}?ticket=${encodeURIComponent(guestTicket)}`);
    const guestState = await guest.nextMessage();
    assert.equal(guestState.type, "room_state");
    assert.equal((guestState.participants as unknown[]).length, 1);

    const joinedNotice = await host.nextMessage();
    assert.equal(joinedNotice.type, "peer_joined");

    // 3. Host sends offer to guest
    host.ws.send(
      JSON.stringify({
        type: "offer",
        targetParticipantId: "guest-1",
        payload: { sdp: "v=0-offer" },
      }),
    );
    const relayedOffer = await guest.nextMessage();
    assert.equal(relayedOffer.type, "offer");
    assert.equal(relayedOffer.fromParticipantId, "host-1");
    assert.deepEqual(relayedOffer.payload, { sdp: "v=0-offer" });

    // 4. Guest tries to toggle recording_state -> forbidden
    guest.ws.send(JSON.stringify({ type: "recording_state", active: true }));
    const forbidden = await guest.nextMessage();
    assert.equal(forbidden.type, "error");
    assert.equal(forbidden.code, "forbidden");

    // 5. Host toggles recording_state -> broadcast to both
    host.ws.send(JSON.stringify({ type: "recording_state", active: true }));
    const hostRec = await host.nextMessage();
    const guestRec = await guest.nextMessage();
    assert.equal(hostRec.type, "recording_state");
    assert.equal(hostRec.active, true);
    assert.equal(guestRec.type, "recording_state");
    assert.equal(guestRec.active, true);

    // 6. Third participant rejected because maxParticipants=2
    const extra = await connectWs(`${server.wsUrl}?ticket=${encodeURIComponent(extraGuestTicket)}`);
    const roomFull = await extra.nextMessage();
    assert.equal(roomFull.type, "error");
    assert.equal(roomFull.code, "room_full");

    host.ws.close();
    guest.ws.close();
    extra.ws.close();
  } finally {
    await server.close();
  }
});
