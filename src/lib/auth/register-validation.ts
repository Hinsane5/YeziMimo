export type RegistrationValidationResult =
  | { ok: true; email: string; password: string }
  | { ok: false; code: "invalid" | "weak" | "mismatch" };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export function validateRegistrationInput(
  rawEmail: string,
  rawPassword: string,
  rawConfirmPassword: string,
): RegistrationValidationResult {
  const email = rawEmail.trim().toLowerCase();
  const password = rawPassword;
  const confirmPassword = rawConfirmPassword;

  if (!email || !EMAIL_PATTERN.test(email) || !password || !confirmPassword) {
    return { ok: false, code: "invalid" };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, code: "weak" };
  }
  if (password !== confirmPassword) {
    return { ok: false, code: "mismatch" };
  }

  return { ok: true, email, password };
}
