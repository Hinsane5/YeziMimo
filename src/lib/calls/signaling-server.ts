import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import {
  type CallRole,
  DEFAULT_MAX_CALL_PARTICIPANTS,
  verifyCallTicket,
} from "./ticket";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const DEFAULT_MAX_SIGNAL_BYTES = 256 * 1024; // 256 KB max SDP/ICE JSON
const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

export type CallParticipantInfo = {
  participantId: string;
  displayName: string;
  role: CallRole;
  audioEnabled: boolean;
  videoEnabled: boolean;
};

export type CallSignalingOptions = {
  ticketSecret: string;
  host?: string;
  port?: number;
  maxParticipants?: number;
  maxMessageBytes?: number;
  onLog?: (event: string, meta?: Record<string, string | number>) => void;
};

export type CallSignalingHandle = {
  server: Server;
  wsUrl: string;
  port: number;
  close: () => Promise<void>;
};

type PeerConnection = {
  socket: Duplex;
  meetingId: string;
  info: CallParticipantInfo;
};

type CallRoom = {
  meetingId: string;
  peers: Map<string, PeerConnection>;
  recordingActive: boolean;
  recordingBy: string | null;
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

function tryDecodeFrame(
  buffer: Buffer,
  maxPayloadBytes: number,
): DecodedFrame | "incomplete" | "too_large" | "protocol_error" {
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

  return {
    fin,
    opcode,
    payload,
    bytesConsumed: totalLen,
  };
}

function writeHttpError(socket: Duplex, statusCode: number, reason: string) {
  if (socket.destroyed || !socket.writable) return;
  socket.write(
    `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
  socket.destroy();
}

export async function createCallSignalingServer(
  options: CallSignalingOptions,
): Promise<CallSignalingHandle> {
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 0;
  const maxParticipants = options.maxParticipants ?? DEFAULT_MAX_CALL_PARTICIPANTS;
  const maxMessageBytes = options.maxMessageBytes ?? DEFAULT_MAX_SIGNAL_BYTES;
  const rooms = new Map<string, CallRoom>();
  const sockets = new Set<Duplex>();

  function getOrCreateRoom(meetingId: string): CallRoom {
    let room = rooms.get(meetingId);
    if (!room) {
      room = {
        meetingId,
        peers: new Map(),
        recordingActive: false,
        recordingBy: null,
      };
      rooms.set(meetingId, room);
    }
    return room;
  }

  function broadcastToRoom(
    room: CallRoom,
    payload: Record<string, unknown>,
    excludeParticipantId?: string,
  ) {
    for (const [id, peer] of room.peers.entries()) {
      if (excludeParticipantId && id === excludeParticipantId) continue;
      sendJson(peer.socket, payload);
    }
  }

  function handlePeerMessage(room: CallRoom, peer: PeerConnection, rawText: string) {
    let msg: unknown;
    try {
      msg = JSON.parse(rawText);
    } catch {
      sendJson(peer.socket, { type: "error", code: "invalid_json" });
      return;
    }
    if (typeof msg !== "object" || msg === null || !("type" in msg) || typeof msg.type !== "string") {
      sendJson(peer.socket, { type: "error", code: "invalid_message" });
      return;
    }

    const record = msg as Record<string, unknown>;
    switch (record.type) {
      case "offer":
      case "answer":
      case "ice_candidate": {
        const targetId =
          typeof record.targetParticipantId === "string" ? record.targetParticipantId : "";
        const target = room.peers.get(targetId);
        if (!target) {
          sendJson(peer.socket, { type: "error", code: "peer_not_found" });
          return;
        }
        sendJson(target.socket, {
          type: record.type,
          fromParticipantId: peer.info.participantId,
          payload: record.payload ?? null,
        });
        return;
      }
      case "media_state": {
        if (typeof record.audioEnabled === "boolean") {
          peer.info.audioEnabled = record.audioEnabled;
        }
        if (typeof record.videoEnabled === "boolean") {
          peer.info.videoEnabled = record.videoEnabled;
        }
        broadcastToRoom(
          room,
          {
            type: "media_state",
            participantId: peer.info.participantId,
            audioEnabled: peer.info.audioEnabled,
            videoEnabled: peer.info.videoEnabled,
          },
          peer.info.participantId,
        );
        return;
      }
      case "recording_state": {
        if (peer.info.role !== "host") {
          sendJson(peer.socket, { type: "error", code: "forbidden" });
          return;
        }
        const active = Boolean(record.active);
        room.recordingActive = active;
        room.recordingBy = active ? peer.info.participantId : null;
        broadcastToRoom(room, {
          type: "recording_state",
          active,
          byParticipantId: room.recordingBy,
        });
        return;
      }
      default: {
        sendJson(peer.socket, { type: "error", code: "unsupported_type" });
      }
    }
  }

  const server = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    if (reqUrl.pathname !== "/call") {
      writeHttpError(socket, 404, "Not Found");
      return;
    }

    const ticket = reqUrl.searchParams.get("ticket") || "";
    const verified = verifyCallTicket(ticket, options.ticketSecret);
    if (!verified.ok) {
      options.onLog?.("call_ws_auth_rejected", { reason: verified.reason });
      writeHttpError(socket, 401, "Unauthorized");
      return;
    }

    const wsKey = req.headers["sec-websocket-key"];
    if (!wsKey || typeof wsKey !== "string") {
      writeHttpError(socket, 400, "Bad Request");
      return;
    }

    const acceptKey = createHash("sha1").update(`${wsKey}${WS_GUID}`).digest("base64");
    socket.write(
      `${[
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${acceptKey}`,
      ].join("\r\n")}\r\n\r\n`,
    );

    sockets.add(socket);

    const { meetingId, participantId, displayName, role } = verified.payload;
    const room = getOrCreateRoom(meetingId);

    // Enforce participant limit (allow reconnect for same participantId)
    if (!room.peers.has(participantId) && room.peers.size >= maxParticipants) {
      options.onLog?.("call_room_full", { meetingId, size: room.peers.size });
      sendJson(socket, { type: "error", code: "room_full", maxParticipants });
      setTimeout(() => {
        sendClose(socket);
        sockets.delete(socket);
      }, 20);
      return;
    }

    const existing = room.peers.get(participantId);
    if (existing) {
      sendClose(existing.socket);
      room.peers.delete(participantId);
    }

    const peer: PeerConnection = {
      socket,
      meetingId,
      info: {
        participantId,
        displayName,
        role,
        audioEnabled: true,
        videoEnabled: false,
      },
    };

    const existingParticipants = Array.from(room.peers.values()).map((p) => p.info);
    room.peers.set(participantId, peer);
    options.onLog?.("call_peer_joined", {
      meetingId,
      role,
      participants: room.peers.size,
    });

    sendJson(socket, {
      type: "room_state",
      meetingId,
      self: peer.info,
      participants: existingParticipants,
      recordingActive: room.recordingActive,
      recordingBy: room.recordingBy,
      maxParticipants,
    });

    broadcastToRoom(
      room,
      {
        type: "peer_joined",
        participant: peer.info,
      },
      participantId,
    );

    let buffer: Buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    let fragmentedChunks: Buffer[] = [];
    let fragmentedOpcode = 0;

    const cleanup = () => {
      sockets.delete(socket);
      const current = room.peers.get(participantId);
      if (current?.socket === socket) {
        room.peers.delete(participantId);
        if (room.recordingActive && room.recordingBy === participantId) {
          room.recordingActive = false;
          room.recordingBy = null;
          broadcastToRoom(room, {
            type: "recording_state",
            active: false,
            byParticipantId: null,
          });
        }
        broadcastToRoom(room, {
          type: "peer_left",
          participantId,
        });
        options.onLog?.("call_peer_left", {
          meetingId,
          participants: room.peers.size,
        });
        if (room.peers.size === 0) {
          rooms.delete(meetingId);
        }
      }
    };

    const processBuffer = () => {
      while (buffer.length > 0) {
        const decoded = tryDecodeFrame(buffer, maxMessageBytes);
        if (decoded === "incomplete") break;
        if (decoded === "too_large") {
          sendJson(socket, { type: "error", code: "message_too_large" });
          sendClose(socket);
          return;
        }
        if (decoded === "protocol_error") {
          sendClose(socket);
          return;
        }
        buffer = buffer.subarray(decoded.bytesConsumed);

        if (decoded.opcode === OPCODE_CLOSE) {
          sendClose(socket);
          return;
        }
        if (decoded.opcode === OPCODE_PING) {
          sendPong(socket, decoded.payload);
          continue;
        }
        if (decoded.opcode === OPCODE_PONG) {
          continue;
        }

        if (decoded.opcode === OPCODE_CONTINUATION) {
          if (fragmentedOpcode === 0) {
            sendClose(socket);
            return;
          }
          fragmentedChunks.push(decoded.payload);
          if (decoded.fin) {
            const full = Buffer.concat(fragmentedChunks);
            const op = fragmentedOpcode;
            fragmentedChunks = [];
            fragmentedOpcode = 0;
            if (op === OPCODE_TEXT) {
              handlePeerMessage(room, peer, full.toString("utf8"));
            }
          }
          continue;
        }

        if (!decoded.fin) {
          fragmentedOpcode = decoded.opcode;
          fragmentedChunks = [decoded.payload];
          continue;
        }

        if (decoded.opcode === OPCODE_TEXT) {
          handlePeerMessage(room, peer, decoded.payload.toString("utf8"));
        }
      }
    };

    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      processBuffer();
    });
    socket.on("close", cleanup);
    socket.on("error", cleanup);

    if (buffer.length > 0) {
      processBuffer();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;

  return {
    server,
    port: actualPort,
    wsUrl: `ws://${host}:${actualPort}/call`,
    close: async () => {
      for (const s of sockets) {
        sendClose(s);
        s.destroy();
      }
      sockets.clear();
      rooms.clear();
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
