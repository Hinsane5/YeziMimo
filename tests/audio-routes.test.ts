import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAudioCompletionHandler,
  createAudioUploadHandlers,
  type AudioCompletionDependencies,
  type AudioUploadDependencies,
} from "../src/lib/audio/upload-routes";

const meetingId = "123e4567-e89b-42d3-a456-426614174000";
const ownerId = "123e4567-e89b-42d3-a456-426614174001";
const audioPath = `${ownerId}/${meetingId}/audio`;
const routeContext = { params: Promise.resolve({ meetingId }) };

function uploadRequest() {
  return new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "meeting.mp3", type: "audio/mpeg", size: 100 }),
  });
}

function makeIsoBox(type: string, payload: Uint8Array) {
  const bytes = new Uint8Array(payload.length + 8);
  new DataView(bytes.buffer).setUint32(0, bytes.length, false);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(payload, 8);
  return bytes;
}

function videoMp4() {
  const ftyp = makeIsoBox("ftyp", new Uint8Array(8));
  const hdlrPayload = new Uint8Array(12);
  hdlrPayload.set(new TextEncoder().encode("vide"), 8);
  const hdlr = makeIsoBox("hdlr", hdlrPayload);
  const mdia = makeIsoBox("mdia", hdlr);
  const trak = makeIsoBox("trak", mdia);
  const moov = makeIsoBox("moov", trak);
  const bytes = new Uint8Array(ftyp.length + moov.length);
  bytes.set(ftyp);
  bytes.set(moov, ftyp.length);
  return bytes;
}

function uploadDependencies(overrides: Partial<AudioUploadDependencies> = {}) {
  const calls: string[] = [];
  const value: AudioUploadDependencies = {
    async getVerifiedUser() {
      calls.push("auth");
      return overrides.getVerifiedUser ? overrides.getVerifiedUser() : { id: ownerId };
    },
    hasServiceRoleConfig() { return overrides.hasServiceRoleConfig ? overrides.hasServiceRoleConfig() : true; },
    getPublicProjectUrl() { return overrides.getPublicProjectUrl ? overrides.getPublicProjectUrl() : "https://demo.supabase.co"; },
    async getMeeting(userId, id) {
      calls.push(`meeting:${userId}:${id}`);
      return overrides.getMeeting ? overrides.getMeeting(userId, id) : { meeting: { audio_path: null }, error: false };
    },
    async createSignedUpload(path) {
      calls.push(`sign:${path}`);
      return overrides.createSignedUpload ? overrides.createSignedUpload(path) : { token: "upload-token", error: false };
    },
    async removeObject(path) {
      calls.push(`remove:${path}`);
      return overrides.removeObject ? overrides.removeObject(path) : { error: false };
    },
  };
  return { value, calls };
}

function completionDependencies(overrides: Partial<AudioCompletionDependencies> = {}) {
  const calls: string[] = [];
  const value: AudioCompletionDependencies = {
    async getVerifiedUser() {
      calls.push("auth");
      return overrides.getVerifiedUser ? overrides.getVerifiedUser() : { id: ownerId };
    },
    async getMeeting(userId, id) {
      calls.push(`meeting:${userId}:${id}`);
      return overrides.getMeeting ? overrides.getMeeting(userId, id) : { meeting: { audio_path: null }, error: false };
    },
    async downloadObject(path) {
      calls.push(`download:${path}`);
      return overrides.downloadObject
        ? overrides.downloadObject(path)
        : { file: new Blob([new Uint8Array([0x49, 0x44, 0x33])], { type: "audio/mpeg" }), missing: false, error: false };
    },
    async removeObject(path) {
      calls.push(`remove:${path}`);
      return overrides.removeObject ? overrides.removeObject(path) : { error: false };
    },
    async finalizeAudio(input) {
      calls.push(`finalize:${input.path}:${input.contentType}:${input.size}`);
      return overrides.finalizeAudio ? overrides.finalizeAudio(input) : { result: "created", error: null };
    },
  };
  return { value, calls };
}

test("audio upload route requires an authenticated meeting owner before signing", async () => {
  const unauthenticated = uploadDependencies({ async getVerifiedUser() { return null; } });
  const unauthenticatedResponse = await createAudioUploadHandlers(unauthenticated.value).POST(uploadRequest(), routeContext);
  assert.equal(unauthenticatedResponse.status, 401);
  assert.deepEqual(unauthenticated.calls, ["auth"]);

  const notOwner = uploadDependencies({
    async getMeeting() { return { meeting: null, error: false }; },
  });
  const notOwnerResponse = await createAudioUploadHandlers(notOwner.value).POST(uploadRequest(), routeContext);
  assert.equal(notOwnerResponse.status, 404);
  assert.deepEqual(notOwner.calls, ["auth", `meeting:${ownerId}:${meetingId}`]);
});

test("audio upload route validates metadata and returns a scoped private upload token", async () => {
  const invalid = uploadDependencies();
  const invalidResponse = await createAudioUploadHandlers(invalid.value).POST(
    new Request("http://localhost", { method: "POST", body: JSON.stringify({ name: "video.mp4", type: "video/mp4", size: 100 }) }),
    routeContext,
  );
  assert.equal(invalidResponse.status, 400);
  assert.deepEqual(invalid.calls, ["auth"]);

  const success = uploadDependencies();
  const response = await createAudioUploadHandlers(success.value).POST(uploadRequest(), routeContext);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    bucket: "meeting-audio",
    path: audioPath,
    token: "upload-token",
    contentType: "audio/mpeg",
    resumableEndpoint: "https://demo.storage.supabase.co/storage/v1/upload/resumable",
  });
  assert.deepEqual(success.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `sign:${audioPath}`, `meeting:${ownerId}:${meetingId}`]);
});

test("audio upload route does not return a signed token after meeting deletion wins the signing race", async () => {
  let meetingReads = 0;
  const inFlight = uploadDependencies({
    async getMeeting() {
      meetingReads += 1;
      return { meeting: meetingReads === 1 ? { audio_path: null } : null, error: false };
    },
  });

  const response = await createAudioUploadHandlers(inFlight.value).POST(uploadRequest(), routeContext);
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /upload-token/);
  assert.deepEqual(inFlight.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `sign:${audioPath}`, `meeting:${ownerId}:${meetingId}`]);
});

test("interrupted upload cleanup only removes an unattached object for its owner", async () => {
  const cleanup = uploadDependencies();
  const response = await createAudioUploadHandlers(cleanup.value).DELETE(new Request("http://localhost", { method: "DELETE" }), routeContext);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { removed: true });
  assert.deepEqual(cleanup.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `remove:${audioPath}`]);

  const attached = uploadDependencies({ async getMeeting() { return { meeting: { audio_path: audioPath }, error: false }; } });
  const attachedResponse = await createAudioUploadHandlers(attached.value).DELETE(new Request("http://localhost", { method: "DELETE" }), routeContext);
  assert.equal(attachedResponse.status, 200);
  assert.deepEqual(await attachedResponse.json(), { removed: false });
  assert.deepEqual(attached.calls, ["auth", `meeting:${ownerId}:${meetingId}`]);
});

test("completion leaves missing uploads unqueued and removes video disguised as MP4 audio", async () => {
  const missing = completionDependencies({ async downloadObject() { return { file: null, missing: true, error: true }; } });
  const missingResponse = await createAudioCompletionHandler(missing.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(missingResponse.status, 409);
  assert.deepEqual(missing.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `download:${audioPath}`]);

  const video = completionDependencies({
    async downloadObject() {
      return { file: new Blob([videoMp4()], { type: "audio/mp4" }), missing: false, error: false };
    },
  });
  const videoResponse = await createAudioCompletionHandler(video.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(videoResponse.status, 400);
  assert.deepEqual(video.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `download:${audioPath}`, `remove:${audioPath}`]);
});

test("completion keeps invalid uploads retryable when private cleanup fails", async () => {
  const invalid = completionDependencies({
    async downloadObject() {
      return { file: new Blob([new Uint8Array([0x00, 0x01, 0x02])], { type: "audio/wav" }), missing: false, error: false };
    },
    async removeObject() { return { error: true }; },
  });
  const response = await createAudioCompletionHandler(invalid.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /belum dapat dibersihkan/);
  assert.deepEqual(invalid.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `download:${audioPath}`, `remove:${audioPath}`]);
});

test("completion requires an authenticated owner before reading Storage", async () => {
  const unauthenticated = completionDependencies({ async getVerifiedUser() { return null; } });
  const unauthenticatedResponse = await createAudioCompletionHandler(unauthenticated.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(unauthenticatedResponse.status, 401);
  assert.deepEqual(unauthenticated.calls, ["auth"]);

  const notOwner = completionDependencies({ async getMeeting() { return { meeting: null, error: false }; } });
  const notOwnerResponse = await createAudioCompletionHandler(notOwner.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(notOwnerResponse.status, 404);
  assert.deepEqual(notOwner.calls, ["auth", `meeting:${ownerId}:${meetingId}`]);
});

test("completion finalizes verified audio once and reports an already attached object", async () => {
  const success = completionDependencies();
  const response = await createAudioCompletionHandler(success.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "queued" });
  assert.deepEqual(success.calls, ["auth", `meeting:${ownerId}:${meetingId}`, `download:${audioPath}`, `finalize:${audioPath}:audio/mpeg:3`]);

  const repeat = completionDependencies({
    async getMeeting() { return { meeting: { audio_path: audioPath }, error: false }; },
  });
  const repeatResponse = await createAudioCompletionHandler(repeat.value)(new Request("http://localhost", { method: "POST" }), routeContext);
  assert.equal(repeatResponse.status, 200);
  assert.deepEqual(await repeatResponse.json(), { status: "already_complete" });
  assert.deepEqual(repeat.calls, ["auth", `meeting:${ownerId}:${meetingId}`]);
});
