import { createCallSignalingServer } from "../src/lib/calls/signaling-server";
import { DEFAULT_MAX_CALL_PARTICIPANTS } from "../src/lib/calls/ticket";

function log(event: string, meta?: Record<string, string | number>) {
  console.log(JSON.stringify({ event, ...meta }));
}

async function main() {
  const ticketSecret =
    process.env.CALL_TICKET_SECRET?.trim() ||
    process.env.REALTIME_TICKET_SECRET?.trim() ||
    process.env.QWEN_ASR_SERVICE_TOKEN?.trim();
  const host = process.env.CALL_WS_HOST?.trim() || "127.0.0.1";
  const port = Number(process.env.CALL_WS_PORT?.trim() || "8767");
  const maxParticipants = Number(
    process.env.CALL_MAX_PARTICIPANTS?.trim() || String(DEFAULT_MAX_CALL_PARTICIPANTS),
  );

  if (!ticketSecret) {
    throw new Error(
      "Call signaling server memerlukan CALL_TICKET_SECRET (atau REALTIME_TICKET_SECRET / QWEN_ASR_SERVICE_TOKEN).",
    );
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("CALL_WS_PORT harus berupa nomor port valid (1-65535).");
  }

  const signaling = await createCallSignalingServer({
    ticketSecret,
    host,
    port,
    maxParticipants:
      Number.isInteger(maxParticipants) && maxParticipants >= 2 ? maxParticipants : DEFAULT_MAX_CALL_PARTICIPANTS,
    onLog: log,
  });

  log("call_signaling_started", { port: signaling.port });

  const stop = async () => {
    log("call_signaling_stopping");
    await signaling.close();
    log("call_signaling_stopped");
    process.exit(0);
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "call_signaling_start_failed";
  console.error(JSON.stringify({ event: "call_signaling_start_failed", message }));
  process.exitCode = 1;
});
