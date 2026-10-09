import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteMeetingCompletely } from "../src/lib/meetings/deletion";

const ownerId = "123e4567-e89b-42d3-a456-426614174001";
const meetingId = "123e4567-e89b-42d3-a456-426614174000";
const audioPath = `${ownerId}/${meetingId}/audio`;

test("meeting deletion clears private audio before cascading meeting data", async () => {
  const calls: string[] = [];
  const result = await deleteMeetingCompletely({
    async getMeeting(owner, meeting) {
      calls.push(`read:${owner}:${meeting}`);
      return { audioPath, error: false, found: true };
    },
    async removeAudio(path) {
      calls.push(`audio:${path}`);
      return { error: false };
    },
    async deleteMeeting(owner, meeting) {
      calls.push(`delete:${owner}:${meeting}`);
      return { error: false };
    },
  }, ownerId, meetingId);

  assert.equal(result, "deleted");
  assert.deepEqual(calls, [`read:${ownerId}:${meetingId}`, `audio:${audioPath}`, `delete:${ownerId}:${meetingId}`]);
});

test("partial meeting deletion can be retried after database deletion fails", async () => {
  const calls: string[] = [];
  let deleteAttempts = 0;
  const dependencies = {
    async getMeeting(owner: string, meeting: string) {
      calls.push(`read:${owner}:${meeting}`);
      return { audioPath, error: false, found: true };
    },
    async removeAudio(path: string) {
      calls.push(`audio:${path}`);
      // A missing object on the second attempt is an idempotent successful cleanup.
      return { error: false };
    },
    async deleteMeeting(owner: string, meeting: string) {
      calls.push(`delete:${owner}:${meeting}`);
      deleteAttempts += 1;
      return { error: deleteAttempts === 1 };
    },
  };

  assert.equal(await deleteMeetingCompletely(dependencies, ownerId, meetingId), "failed");
  assert.equal(await deleteMeetingCompletely(dependencies, ownerId, meetingId), "deleted");
  assert.deepEqual(calls, [
    `read:${ownerId}:${meetingId}`, `audio:${audioPath}`, `delete:${ownerId}:${meetingId}`,
    `read:${ownerId}:${meetingId}`, `audio:${audioPath}`, `delete:${ownerId}:${meetingId}`,
  ]);
});

test("meeting deletion keeps the row when private audio cleanup fails", async () => {
  let rowDeleted = false;
  const result = await deleteMeetingCompletely({
    async getMeeting() { return { audioPath, error: false, found: true }; },
    async removeAudio() { return { error: true }; },
    async deleteMeeting() { rowDeleted = true; return { error: false }; },
  }, ownerId, meetingId);

  assert.equal(result, "failed");
  assert.equal(rowDeleted, false);
});

test("meeting deletion refuses a noncanonical audio path and leaves the row intact", async () => {
  let audioRemoved = false;
  let rowDeleted = false;
  const result = await deleteMeetingCompletely({
    async getMeeting() { return { audioPath: "another-owner/another-meeting/audio", error: false, found: true }; },
    async removeAudio() { audioRemoved = true; return { error: false }; },
    async deleteMeeting() { rowDeleted = true; return { error: false }; },
  }, ownerId, meetingId);

  assert.equal(result, "failed");
  assert.equal(audioRemoved, false);
  assert.equal(rowDeleted, false);
});

test("meeting deletion removes the canonical path for an unfinished upload", async () => {
  let removedPath: string | null = null;
  const result = await deleteMeetingCompletely({
    async getMeeting() { return { audioPath: null, error: false, found: true }; },
    async removeAudio(path) { removedPath = path; return { error: false }; },
    async deleteMeeting() { return { error: false }; },
  }, ownerId, meetingId);

  assert.equal(result, "deleted");
  assert.equal(removedPath, audioPath);
});
