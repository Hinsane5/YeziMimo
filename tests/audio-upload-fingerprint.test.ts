import assert from "node:assert/strict";
import { test } from "node:test";
import { createResumableUploadFingerprint } from "../src/lib/audio/upload-fingerprint";

const file = { name: "meeting.webm", type: "audio/webm", size: 128, lastModified: 1 };
const options = {
  endpoint: "https://storage.example.test/upload/resumable",
  metadata: { bucketName: "meeting-audio", objectName: "owner-a/meeting-a/audio" },
};

test("TUS fingerprints remain stable for the same file and destination", async () => {
  assert.equal(
    await createResumableUploadFingerprint(file, options),
    await createResumableUploadFingerprint(file, options),
  );
});

test("TUS fingerprints do not reuse an upload for another meeting or owner", async () => {
  const original = await createResumableUploadFingerprint(file, options);
  const anotherMeeting = await createResumableUploadFingerprint(file, {
    ...options,
    metadata: { ...options.metadata, objectName: "owner-a/meeting-b/audio" },
  });
  const anotherOwner = await createResumableUploadFingerprint(file, {
    ...options,
    metadata: { ...options.metadata, objectName: "owner-b/meeting-a/audio" },
  });

  assert.notEqual(original, anotherMeeting);
  assert.notEqual(original, anotherOwner);
});
