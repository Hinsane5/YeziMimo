import { redirect } from "next/navigation";
import { getRuntimeConfiguration } from "@/lib/runtime-configuration";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VerifiedUser = {
  id: string;
  email: string | null;
};

export async function getVerifiedUser(): Promise<VerifiedUser | null> {
  const configuration = getRuntimeConfiguration();

  if (!configuration.supabase.ready) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    const userId = claims?.sub;

    if (error || !claims || typeof userId !== "string" || userId.length === 0) {
      return null;
    }

    return {
      id: userId,
      email: typeof claims.email === "string" ? claims.email : null,
    };
  } catch {
    return null;
  }
}

export async function requireVerifiedUser(): Promise<VerifiedUser> {
  if (!getRuntimeConfiguration().supabase.ready) {
    redirect("/login?setup=required");
  }

  const user = await getVerifiedUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}
