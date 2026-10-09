import assert from "node:assert/strict";
import test from "node:test";
import { getSupabasePublicConfig } from "../src/lib/supabase/config";

test("Supabase Auth stays unconfigured when either public setting is missing", () => {
  assert.equal(getSupabasePublicConfig({}), null);
  assert.equal(
    getSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co" }),
    null,
  );
});

test("Supabase Auth trims and returns only the public browser settings", () => {
  assert.deepEqual(
    getSupabasePublicConfig({
      NEXT_PUBLIC_SUPABASE_URL: " https://project.supabase.co ",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " public-example-key ",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-secret",
    }),
    {
      url: "https://project.supabase.co",
      publishableKey: "public-example-key",
    },
  );
});
