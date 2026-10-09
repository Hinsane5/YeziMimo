import assert from "node:assert/strict";
import { test } from "node:test";
import { AudioUploadRequestError, getAudioUploadFailureMessage } from "../src/lib/audio/user-messages";

test("audio upload errors show safe API guidance or a generic network message", () => {
  assert.equal(getAudioUploadFailureMessage(new AudioUploadRequestError("Format audio tidak valid.")), "Format audio tidak valid.");
  assert.equal(
    getAudioUploadFailureMessage(new Error("secret storage endpoint response")),
    "Unggahan terputus atau jaringan tidak tersedia. Periksa koneksi lalu coba lagi.",
  );
  assert.doesNotMatch(getAudioUploadFailureMessage(new Error("secret storage endpoint response")), /secret storage endpoint response/);
});
