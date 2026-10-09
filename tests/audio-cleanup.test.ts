import assert from "node:assert/strict";
import { test } from "node:test";
import { isMissingStorageObjectError } from "../src/lib/audio/storage-errors";
import { processNextPendingAudioDeletion } from "../src/lib/worker/audio-cleanup";

const task = {
  owner_id: "123e4567-e89b-42d3-a456-426614174001",
  meeting_id: "123e4567-e89b-42d3-a456-426614174000",
};

test("pending audio cleanup removes only the canonical object before acknowledging the task", async () => {
  const calls: string[] = [];
  const processed = await processNextPendingAudioDeletion({
    async getNextPending() { calls.push("read"); return { task, error: false }; },
    async removeAudio(path) { calls.push(`remove:${path}`); return { error: false }; },
    async deletePending(ownerId, meetingId) { calls.push(`ack:${ownerId}:${meetingId}`); return { error: false }; },
  });

  assert.equal(processed, true);
  assert.deepEqual(calls, [
    "read",
    `remove:${task.owner_id}/${task.meeting_id}/audio`,
    `ack:${task.owner_id}:${task.meeting_id}`,
  ]);
});

test("pending audio cleanup leaves the task queued when Storage removal fails", async () => {
  let acknowledged = false;
  await assert.rejects(processNextPendingAudioDeletion({
    async getNextPending() { return { task, error: false }; },
    async removeAudio() { return { error: true }; },
    async deletePending() { acknowledged = true; return { error: false }; },
  }), /audio_cleanup_storage_unavailable/);
  assert.equal(acknowledged, false);
});

test("pending audio cleanup refuses malformed paths and preserves the task", async () => {
  let removed = false;
  let acknowledged = false;
  await assert.rejects(processNextPendingAudioDeletion({
    async getNextPending() { return { task: { ...task, owner_id: "another-owner" }, error: false }; },
    async removeAudio() { removed = true; return { error: false }; },
    async deletePending() { acknowledged = true; return { error: false }; },
  }), /invalid_audio_cleanup_task/);
  assert.equal(removed, false);
  assert.equal(acknowledged, false);
});

test("pending audio cleanup treats an empty queue as a no-op", async () => {
  let calls = 0;
  const processed = await processNextPendingAudioDeletion({
    async getNextPending() { return { task: null, error: false }; },
    async removeAudio() { calls += 1; return { error: false }; },
    async deletePending() { calls += 1; return { error: false }; },
  });

  assert.equal(processed, false);
  assert.equal(calls, 0);
});

test("missing private Storage objects are safe to acknowledge as already cleaned", () => {
  assert.equal(isMissingStorageObjectError({ status: 404 }), true);
  assert.equal(isMissingStorageObjectError({ statusCode: "404" }), true);
  assert.equal(isMissingStorageObjectError({ code: "NoSuchKey" }), true);
  assert.equal(isMissingStorageObjectError({ code: "not_found" }), true);
  assert.equal(isMissingStorageObjectError({ status: 500 }), false);
  assert.equal(isMissingStorageObjectError(new Error("not found")), false);
});
