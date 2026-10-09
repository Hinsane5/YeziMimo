import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

export function hasSupabaseServiceRoleConfig(environment: Record<string, string | undefined> = process.env) {
  return Boolean(getSupabasePublicConfig(environment) && environment.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function createSupabaseServiceRoleClient() {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!config || !serviceRoleKey) {
    throw new Error("Supabase server belum dikonfigurasi.");
  }

  return createClient(config.url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
