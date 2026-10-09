"use server";

import { redirect } from "next/navigation";
import { getRuntimeConfiguration } from "@/lib/runtime-configuration";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function readTextField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function signIn(formData: FormData) {
  if (!getRuntimeConfiguration().supabase.ready) {
    redirect("/login?setup=required");
  }

  const email = readTextField(formData, "email").trim();
  const password = readTextField(formData, "password");

  if (email.length === 0 || !email.includes("@") || password.length === 0) {
    redirect("/login?error=invalid");
  }

  let signInFailed = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    signInFailed = Boolean(error);
  } catch {
    redirect("/login?error=service");
  }

  if (signInFailed) {
    redirect("/login?error=credentials");
  }

  redirect("/meetings");
}

export async function signOut() {
  if (getRuntimeConfiguration().supabase.ready) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  redirect("/login?status=signed-out");
}
