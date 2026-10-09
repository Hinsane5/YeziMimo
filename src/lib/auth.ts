import { redirect } from "next/navigation";
import { getRuntimeConfiguration } from "@/lib/runtime-configuration";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VerifiedUser = {
  id: string;
  email: string | null;
};

type ClaimsGetter = () => Promise<{
  data: { claims?: object | null } | null;
  error: unknown | null;
}>;

export async function resolveVerifiedUser(getClaims: ClaimsGetter): Promise<VerifiedUser | null> {
  try {
    const { data, error } = await getClaims();
    const claims = data?.claims as Record<string, unknown> | null | undefined;
    const userId = claims?.sub;

    if (error || typeof userId !== "string" || userId.length === 0) {
      return null;
    }

    return {
      id: userId,
      email: typeof claims?.email === "string" ? claims.email : null,
    };
  } catch {
    return null;
  }
}

export async function getVerifiedUser(): Promise<VerifiedUser | null> {
  const configuration = getRuntimeConfiguration();

  if (!configuration.supabase.ready) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    return resolveVerifiedUser(() => supabase.auth.getClaims());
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
