import {
  DEFAULT_QWEN_ASR_URL,
  normalizeQwenAsrUrl,
} from "../src/lib/worker/qwen-transcription";
import { createRealtimeGatewayServer } from "../src/lib/realtime/ws-gateway";

function log(event: string, meta?: Record<string, string | number>) {
  console.log(JSON.stringify({ event, ...meta }));
}

async function main() {
  const qwenAsrServiceToken = process.env.QWEN_ASR_SERVICE_TOKEN?.trim();
  const ticketSecret = process.env.REALTIME_TICKET_SECRET?.trim() || qwenAsrServiceToken;
  const host = process.env.REALTIME_WS_HOST?.trim() || "127.0.0.1";
  const port = Number(process.env.REALTIME_WS_PORT?.trim() || "8766");

  if (!qwenAsrServiceToken || !ticketSecret) {
    throw new Error(
      "WebSocket gateway memerlukan QWEN_ASR_SERVICE_TOKEN (dan opsional REALTIME_TICKET_SECRET).",
    );
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("REALTIME_WS_PORT harus berupa nomor port valid (1-65535).");
  }

  let qwenAsrUrl: string;
  try {
    qwenAsrUrl = normalizeQwenAsrUrl(process.env.QWEN_ASR_URL?.trim() || DEFAULT_QWEN_ASR_URL);
  } catch {
    throw new Error("QWEN_ASR_URL harus menunjuk ke service Qwen lokal pada path /transcribe.");
  }

  const gateway = await createRealtimeGatewayServer({
    ticketSecret,
    host,
    port,
    qwenAsrUrl,
    qwenAsrServiceToken,
    onLog: log,
  });

  log("ws_gateway_started", { port: gateway.port });

  const stop = async () => {
    log("ws_gateway_stopping");
    await gateway.close();
    log("ws_gateway_stopped");
    process.exit(0);
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "ws_gateway_start_failed";
  console.error(JSON.stringify({ event: "ws_gateway_start_failed", message }));
  process.exitCode = 1;
});
