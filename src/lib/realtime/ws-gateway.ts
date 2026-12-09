import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { requestQwenTranscription } from "../worker/qwen-transcription";
import { verifyRealtimeTicket } from "./ticket";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const DEFAULT_MAX_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB per live chunk
const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

export type RealtimeTranscribeFn = (input: {
  audio: ArrayBuffer;
  mimeType: string;
  signal?: AbortSignal;
}) => Promise<string>;

export type RealtimeGatewayOptions = {
  ticketSecret: string;
  host?: string;
  port?: number;
  maxChunkBytes?: number;
  qwenAsrUrl?: string;
  qwenAsrServiceToken?: string;
  transcribe?: RealtimeTranscribeFn;
  onLog?: (event: string, meta?: Record<string, string | number>) => void;
};

export type RealtimeGatewayHandle = {
  server: Server;
  wsUrl: string;
  port: number;
  close: () => Promise<void>;
};

function encodeServerFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendJson(socket: Duplex, payload: Record<string, unknown>) {
  if (socket.destroyed || !socket.writable) return;
  const data = Buffer.from(JSON.stringify(payload), "utf8");
  socket.write(encodeServerFrame(OPCODE_TEXT, data));
}

function sendClose(socket: Duplex) {
  if (socket.destroyed || !socket.writable) return;
  socket.write(encodeServerFrame(OPCODE_CLOSE, Buffer.alloc(0)));
  socket.end();
}

function sendPong(socket: Duplex, payload: Buffer) {
  if (socket.destroyed || !socket.writable) return;
  socket.write(encodeServerFrame(OPCODE_PONG, payload));
}

type DecodedFrame = {
  fin: boolean;
  opcode: number;
  payload: Buffer;
  bytesConsumed: number;
};

function tryDecodeFrame(buffer: Buffer, maxPayloadBytes: number): DecodedFrame | "incomplete" | "too_large" | "protocol_error" {
  if (buffer.length < 2) return "incomplete";
  const firstByte = buffer[0];
  const secondByte = buffer[1];
  const fin = (firstByte & 0x80) !== 0;
  const opcode = firstByte & 0x0f;
  const masked = (secondByte & 0x80) !== 0;
  let payloadLen = secondByte & 0x7f;
  let offset = 2;

  if (!masked) {
    return "protocol_error";
  }

  if (payloadLen === 126) {
    if (buffer.length < offset + 2) return "incomplete";
    payloadLen = buffer.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLen === 127) {
    if (buffer.length < offset + 8) return "incomplete";
    const bigLen = buffer.readBigUInt64BE(offset);
    if (bigLen > BigInt(maxPayloadBytes)) return "too_large";
    payloadLen = Number(bigLen);
    offset += 8;
  }

  if (payloadLen > maxPayloadBytes) return "too_large";
  const totalLen = offset + 4 + payloadLen;
  if (buffer.length < totalLen) return "incomplete";

  const maskKey = buffer.subarray(offset, offset + 4);
  const maskedPayload = buffer.subarray(offset + 4, totalLen);
  const payload = Buffer.allocUnsafe(payloadLen);
  for (let i = 0; i < payloadLen; i += 1) {
    payload[i] = maskedPayload[i] ^ maskKey[i & 3];
  }

  return { fin, opcode, payload, bytesConsumed: totalLen };
}

function rejectUpgrade(socket: Duplex, statusLine: string) {
  socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export async function createRealtimeGatewayServer(
  options: RealtimeGatewayOptions,
): Promise<RealtimeGatewayHandle> {
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 8766;
  const maxChunkBytes = options.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES;
  const transcribe: RealtimeTranscribeFn =
    options.transcribe ??
    (async ({ audio, mimeType, signal }) => {
      if (!options.qwenAsrUrl || !options.qwenAsrServiceToken) {
        throw new Error("qwen_asr_unconfigured");
      }
      const result = await requestQwenTranscription({
        url: options.qwenAsrUrl,
        serviceToken: options.qwenAsrServiceToken,
        mimeType,
        audio,
        signal,
      });
      return result.text;
    });

  const activeSockets = new Set<Duplex>();
  const server = createServer((_req, res) => {
    res.writeHead(426, { "content-type": "text/plain" });
    res.end("Upgrade Required");
  });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const upgradeHeader = req.headers.upgrade?.toLowerCase();
    const wsKey = req.headers["sec-websocket-key"];
    if (upgradeHeader !== "websocket" || typeof wsKey !== "string" || !wsKey.trim()) {
      rejectUpgrade(socket, "400 Bad Request");
      return;
    }

    const reqUrl = new URL(req.url ?? "/", `http://${host}`);
    if (reqUrl.pathname !== "/ws") {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }

    const ticket = reqUrl.searchParams.get("ticket") ?? "";
    const verified = verifyRealtimeTicket(ticket, options.ticketSecret);
    if (!verified.ok) {
      options.onLog?.("ws_auth_rejected", { reason: verified.reason });
      rejectUpgrade(socket, "401 Unauthorized");
      return;
    }

    const acceptKey = createHash("sha1")
      .update(wsKey.trim() + WS_GUID)
      .digest("base64");

    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${acceptKey}`,
        "",
        "",
      ].join("\r\n"),
    );

    activeSockets.add(socket);
    options.onLog?.("ws_connected", { meetingId: verified.payload.meetingId });

    let incomingBuffer: Buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    let fragmentedOpcode: number | null = null;
    let fragmentedChunks: Buffer[] = [];
    let fragmentedBytes = 0;
    let busy = false;
    let seq = 0;
    let currentMimeType = "audio/webm";
    const connectionAbort = new AbortController();

    sendJson(socket, { type: "ready" });

    const processAudioFrame = async (payload: Buffer) => {
      if (busy) {
        sendJson(socket, { type: "dropped", reason: "busy" });
        return;
      }
      busy = true;
      try {
        const audio = payload.buffer.slice(
          payload.byteOffset,
          payload.byteOffset + payload.byteLength,
        ) as ArrayBuffer;
        const text = (
          await transcribe({
            audio,
            mimeType: currentMimeType,
            signal: connectionAbort.signal,
          })
        ).trim();
        if (text) {
          seq += 1;
          sendJson(socket, { type: "transcript", seq, text });
        }
      } catch {
        if (!connectionAbort.signal.aborted) {
          sendJson(socket, { type: "error", code: "asr_unavailable" });
        }
      } finally {
        busy = false;
      }
    };

    const handleData = (chunk: Buffer) => {
      incomingBuffer = incomingBuffer.length > 0 ? Buffer.concat([incomingBuffer, chunk]) : chunk;

      while (incomingBuffer.length > 0) {
        const decoded = tryDecodeFrame(incomingBuffer, maxChunkBytes);
        if (decoded === "incomplete") break;
        if (decoded === "too_large") {
          sendJson(socket, { type: "error", code: "chunk_too_large" });
          sendClose(socket);
          return;
        }
        if (decoded === "protocol_error") {
          sendClose(socket);
          return;
        }

        incomingBuffer = incomingBuffer.subarray(decoded.bytesConsumed);

        if (decoded.opcode === OPCODE_CLOSE) {
          sendClose(socket);
          return;
        }
        if (decoded.opcode === OPCODE_PING) {
          sendPong(socket, decoded.payload);
          continue;
        }

        let messageOpcode = decoded.opcode;
        let messagePayload = decoded.payload;

        if (decoded.opcode === OPCODE_CONTINUATION) {
          if (fragmentedOpcode === null) {
            sendClose(socket);
            return;
          }
          fragmentedBytes += decoded.payload.length;
          if (fragmentedBytes > maxChunkBytes) {
            sendJson(socket, { type: "error", code: "chunk_too_large" });
            sendClose(socket);
            return;
          }
          fragmentedChunks.push(decoded.payload);
          if (!decoded.fin) continue;
          messageOpcode = fragmentedOpcode;
          messagePayload = Buffer.concat(fragmentedChunks);
          fragmentedOpcode = null;
          fragmentedChunks = [];
          fragmentedBytes = 0;
        } else if (!decoded.fin) {
          fragmentedOpcode = decoded.opcode;
          fragmentedChunks = [decoded.payload];
          fragmentedBytes = decoded.payload.length;
          continue;
        }

        if (messageOpcode === OPCODE_TEXT) {
          try {
            const msg = JSON.parse(messagePayload.toString("utf8")) as {
              type?: string;
              mimeType?: string;
            };
            if (msg.type === "config" && typeof msg.mimeType === "string" && msg.mimeType.startsWith("audio/")) {
              currentMimeType = msg.mimeType;
            }
          } catch {
            // Ignore malformed control frames.
          }
          continue;
        }
        if (messageOpcode === OPCODE_BINARY && messagePayload.length > 0) {
          void processAudioFrame(messagePayload);
        }
      }
    };

    socket.on("data", handleData);
    socket.on("close", () => {
      connectionAbort.abort();
      activeSockets.delete(socket);
      options.onLog?.("ws_disconnected", { meetingId: verified.payload.meetingId });
    });
    socket.on("error", () => {
      connectionAbort.abort();
      activeSockets.delete(socket);
    });

    if (incomingBuffer.length > 0) {
      const initial = incomingBuffer;
      incomingBuffer = Buffer.alloc(0);
      handleData(initial);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : requestedPort;
  const wsUrl = `ws://${host}:${actualPort}/ws`;

  return {
    server,
    wsUrl,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of activeSockets) {
          s.destroy();
        }
        activeSockets.clear();
        server.close(() => resolve());
      }),
  };
}
