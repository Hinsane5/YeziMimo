import Link from "next/link";
import { redirect } from "next/navigation";
import { registerAccount } from "@/app/register/actions";
import { getVerifiedUser } from "@/lib/auth";
import { getRuntimeConfiguration } from "@/lib/runtime-configuration";

type RegisterPageProps = {
  searchParams: Promise<{ error?: string }>;
};

const errorMessages: Record<string, string> = {
  invalid: "Masukkan email dan kata sandi yang valid.",
  weak: "Kata sandi minimal 8 karakter.",
  mismatch: "Konfirmasi kata sandi tidak cocok.",
  exists: "Email sudah terdaftar. Silakan langsung masuk.",
  service: "Layanan registrasi belum merespons. Coba lagi beberapa saat lagi.",
};

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const configuration = getRuntimeConfiguration();
  const query = await searchParams;

  if (configuration.supabase.ready && (await getVerifiedUser())) {
    redirect("/meetings");
  }

  return (
    <main className="auth-shell">
      <Link className="brand auth-brand" href="/" aria-label="YeziMimo, beranda">
        <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
        <span>yezi<span className="brand-soft">mimo</span></span>
      </Link>

      <section className="auth-card" aria-labelledby="register-title">
        <p className="eyebrow"><span className="eyebrow-line" /> BUAT AKUN BARU</p>
        <h1 id="register-title">Daftar ke YeziMimo</h1>
        <p className="auth-description">
          Masukkan email dan kata sandi untuk langsung membuat akun dan masuk ke ruang rapat.
        </p>

        {!configuration.supabase.ready ? (
          <div className="auth-notice" role="status">
            <h2>Supabase belum dikonfigurasi</h2>
            <p>Lengkapi konfigurasi Supabase di server agar registrasi dapat digunakan.</p>
          </div>
        ) : (
          <>
            {query.error && errorMessages[query.error] && (
              <p className="auth-error" role="alert">{errorMessages[query.error]}</p>
            )}
            <form className="auth-form" action={registerAccount}>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
              <label htmlFor="password">Kata sandi (minimal 8 karakter)</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
              <label htmlFor="confirmPassword">Konfirmasi kata sandi</label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
              <button className="primary-button" type="submit">Daftar</button>
            </form>
          </>
        )}

        <p style={{ marginTop: "20px", fontSize: "13px", color: "#5b7169" }}>
          Sudah punya akun?{" "}
          <Link href="/login" style={{ color: "#175c4c", fontWeight: 700, textDecoration: "underline" }}>
            Masuk di sini
          </Link>
        </p>
        <Link className="auth-home-link" href="/">Kembali ke beranda</Link>
      </section>
    </main>
  );
}
