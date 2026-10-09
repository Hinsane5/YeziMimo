import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveVerifiedUser } from "../src/lib/auth";

test("verified identity requires a successful claims response with a subject", async () => {
  assert.deepEqual(
    await resolveVerifiedUser(async () => ({ data: { claims: { sub: "owner-1", email: "person@example.com" } }, error: null })),
    { id: "owner-1", email: "person@example.com" },
  );
  assert.equal(await resolveVerifiedUser(async () => ({ data: { claims: { email: "person@example.com" } }, error: null })), null);
  assert.equal(await resolveVerifiedUser(async () => ({ data: { claims: { sub: "" } }, error: null })), null);
  assert.equal(await resolveVerifiedUser(async () => ({ data: { claims: { sub: "owner-1" } }, error: new Error("invalid token") })), null);
  assert.equal(await resolveVerifiedUser(async () => ({ data: null, error: null })), null);
  assert.equal(await resolveVerifiedUser(async () => { throw new Error("session unavailable"); }), null);
});
