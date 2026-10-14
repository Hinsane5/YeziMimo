import assert from "node:assert/strict";
import test from "node:test";
import { getRuntimeConfiguration } from "../src/lib/runtime-configuration";

test("reports required Supabase and Qwen variables missing when no configuration exists", () => {
  const configuration = getRuntimeConfiguration({});

  assert.deepEqual(configuration.supabase.missingVariables, [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  ]);
  assert.deepEqual(configuration.worker.missingVariables, [
    "SUPABASE_SERVICE_ROLE_KEY",
    "QWEN_ASR_SERVICE_TOKEN",
  ]);
  assert.equal(configuration.supabase.ready, false);
  assert.equal(configuration.worker.ready, false);
});

test("reports worker requirements separately when only public Supabase settings exist", () => {
  const configuration = getRuntimeConfiguration({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-example-key",
  });

  assert.equal(configuration.supabase.ready, true);
  assert.deepEqual(configuration.supabase.missingVariables, []);
  assert.equal(configuration.worker.ready, false);
  assert.deepEqual(configuration.worker.missingVariables, [
    "SUPABASE_SERVICE_ROLE_KEY",
    "QWEN_ASR_SERVICE_TOKEN",
  ]);
});

test("requires the Qwen token and treats whitespace-only values as missing", () => {
  const configuration = getRuntimeConfiguration({
    SUPABASE_SERVICE_ROLE_KEY: "service-role-value",
    QWEN_ASR_SERVICE_TOKEN: "  \t ",
  });

  assert.equal(configuration.worker.ready, false);
  assert.deepEqual(configuration.worker.missingVariables, ["QWEN_ASR_SERVICE_TOKEN"]);
});

test("does not require OpenAI or an explicit Qwen URL for worker readiness", () => {
  const configuration = getRuntimeConfiguration({
    SUPABASE_SERVICE_ROLE_KEY: "service-role-value",
    QWEN_ASR_SERVICE_TOKEN: "qwen-token-value",
  });

  assert.equal(configuration.worker.ready, true);
  assert.deepEqual(configuration.worker.missingVariables, []);
});

test("marks configured services ready without returning secret values", () => {
  const configuration = getRuntimeConfiguration({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-example-key",
    SUPABASE_SERVICE_ROLE_KEY: "private-example-key",
    QWEN_ASR_SERVICE_TOKEN: "qwen-secret-example-token",
    OPENAI_API_KEY: "unused-openai-secret-example-key",
  });

  assert.deepEqual(configuration, {
    supabase: { ready: true, missingVariables: [] },
    worker: { ready: true, missingVariables: [] },
  });
  const serializedConfiguration = JSON.stringify(configuration);
  assert.equal(serializedConfiguration.includes("private-example-key"), false);
  assert.equal(serializedConfiguration.includes("qwen-secret-example-token"), false);
  assert.equal(serializedConfiguration.includes("unused-openai-secret-example-key"), false);
});
