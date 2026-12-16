"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { validateRegistrationInput } from "@/lib/auth/register-validation";

export async function registerAccount(formData: FormData) {
  const rawEmail = String(formData.get("email") ?? "");
  const rawPassword = String(formData.get("password") ?? "");
  const rawConfirmPassword = String(formData.get("confirmPassword") ?? "");

  const validation = validateRegistrationInput(rawEmail, rawPassword, rawConfirmPassword);
  if (!validation.ok) {
    redirect(`/register?error=${validation.code}`);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    redirect("/register?error=service");
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { error } = await supabase.auth.admin.createUser({
    email: validation.email,
    password: validation.password,
    email_confirm: true,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      redirect("/register?error=exists");
    }
    redirect("/register?error=service");
  }

  redirect("/login?status=registered");
}
