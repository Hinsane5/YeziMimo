import assert from "node:assert/strict";
import test from "node:test";
import { createRealtimeTicket } from "../src/lib/realtime/ticket";
import { createRealtimeGatewayServer } from "../src/lib/realtime/ws-gateway";

const SECRET = "test-realtime-secret-key-32-chars";
const MEETING_ID = "11111111-1111-4111-8111-111111111111";

function nextMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      cleanup();
      resolve(JSON.parse(String(event.data)) as Record<string, unknown>);
    };
    const onError = (err: Event) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      ws.removeEventListener("message", onMessage);
      ws.removeEventListener("error", onError);
    };
    ws.addEventListener("message", onMessage);
    ws.addEventListener("error", onError);
  });
}

test("WebSocket gateway rejects connection with invalid ticket", async () => {
  const gateway = await createRealtimeGatewayServer({
    ticketSecret: SECRET,
    transcribe: async () => "ok",
    port: 0,
  });

  try {
    const ws = new WebSocket(`${gateway.wsUrl}?ticket=invalid`);
    const closed = await new Promise<boolean>((resolve) => {
      ws.addEventListener("error", () => resolve(true));
      ws.addEventListener("open", () => resolve(false));
    });
    assert.equal(closed, true);
  } finally {
    await gateway.close();
  }
});

test("WebSocket gateway authenticates ticket, transcribes binary audio, and applies drop-if-busy", async () => {
  let resolveFirst!: (value: string) => void;
  let calls = 0;

  const gateway = await createRealtimeGatewayServer({
    ticketSecret: SECRET,
    transcribe: async () => {
      calls += 1;
      if (calls === 1) {
        return new Promise<string>((resolve) => {
          resolveFirst = resolve;
        });
      }
      throw new Error("provider secret detail");
    },
    port: 0,
  });

  try {
    const ticket = createRealtimeTicket({
      userId: "user-1",
      meetingId: MEETING_ID,
      secret: SECRET,
    });
    const ws = new WebSocket(`${gateway.wsUrl}?ticket=${encodeURIComponent(ticket)}`);

    const ready = await nextMessage(ws);
    assert.equal(ready.type, "ready");

    // Send first chunk (holds transcribe open)
    ws.send(new Uint8Array([1, 2, 3, 4]));
    // Send second chunk immediately while busy -> should be dropped
    const droppedPromise = nextMessage(ws);
    ws.send(new Uint8Array([5, 6, 7, 8]));
    const dropped = await droppedPromise;
    assert.deepEqual(dropped, { type: "dropped", reason: "busy" });

    // Resolve first chunk -> should emit transcript
    const transcriptPromise = nextMessage(ws);
    resolveFirst("Halo peserta rapat");
    const transcript = await transcriptPromise;
    assert.deepEqual(transcript, { type: "transcript", seq: 1, text: "Halo peserta rapat" });

    // Send another chunk -> transcribe throws -> safe error without leaking message
    const errorPromise = nextMessage(ws);
    ws.send(new Uint8Array([9, 10, 11, 12]));
    const errMsg = await errorPromise;
    assert.deepEqual(errMsg, { type: "error", code: "asr_unavailable" });

    ws.close();
  } finally {
    await gateway.close();
  }
});
