import assert from "node:assert/strict";
import test from "node:test";
import { getRuntimeConfiguration } from "../src/lib/runtime-configuration";

test("reports all service variables missing when no credentials are configured", () => {
  const configuration = getRuntimeConfiguration({});

  assert.deepEqual(configuration.supabase.missingVariables, [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  ]);
  assert.deepEqual(configuration.worker.missingVariables, [
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
  ]);
  assert.equal(configuration.supabase.ready, false);
  assert.equal(configuration.worker.ready, false);
});

test("reports each service separately when only public Supabase settings exist", () => {
  const configuration = getRuntimeConfiguration({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-example-key",
  });

  assert.equal(configuration.supabase.ready, true);
  assert.deepEqual(configuration.supabase.missingVariables, []);
  assert.equal(configuration.worker.ready, false);
  assert.deepEqual(configuration.worker.missingVariables, [
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
  ]);
});

test("marks configured services ready without returning secret values", () => {
  const configuration = getRuntimeConfiguration({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-example-key",
    SUPABASE_SERVICE_ROLE_KEY: "private-example-key",
    OPENAI_API_KEY: "secret-example-key",
  });

  assert.deepEqual(configuration, {
    supabase: { ready: true, missingVariables: [] },
    worker: { ready: true, missingVariables: [] },
  });
  assert.equal(JSON.stringify(configuration).includes("secret-example-key"), false);
});
