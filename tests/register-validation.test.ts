import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateRegistrationInput } from "../src/lib/auth/register-validation";

describe("validateRegistrationInput", () => {
  it("accepts valid email with matching password >= 8 chars and normalizes email", () => {
    const res = validateRegistrationInput("  User@Example.COM ", "Rahasia123!", "Rahasia123!");
    assert.deepEqual(res, {
      ok: true,
      email: "user@example.com",
      password: "Rahasia123!",
    });
  });

  it("rejects mismatched confirm password", () => {
    const res = validateRegistrationInput("user@example.com", "Rahasia123!", "Beda1234!");
    assert.deepEqual(res, { ok: false, code: "mismatch" });
  });

  it("rejects short password", () => {
    const res = validateRegistrationInput("user@example.com", "1234567", "1234567");
    assert.deepEqual(res, { ok: false, code: "weak" });
  });

  it("rejects malformed email", () => {
    const res = validateRegistrationInput("bukan-email", "Rahasia123!", "Rahasia123!");
    assert.deepEqual(res, { ok: false, code: "invalid" });
  });
});
