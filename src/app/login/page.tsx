import Link from "next/link";
import { redirect } from "next/navigation";
import { getRuntimeConfiguration } from "@/lib/runtime-configuration";
import { getVerifiedUser } from "@/lib/auth";
import { signIn } from "@/app/login/actions";

type LoginPageProps = {
  searchParams: Promise<{ error?: string; setup?: string; status?: string }>;
};

const errorMessages: Record<string, string> = {
  credentials: "Email atau kata sandi tidak cocok. Periksa kembali lalu coba lagi.",
  invalid: "Masukkan email dan kata sandi yang valid.",
  service: "Layanan autentikasi belum merespons. Coba lagi beberapa saat lagi.",
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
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

      <section className="auth-card" aria-labelledby="login-title">
        <p className="eyebrow"><span className="eyebrow-line" /> RUANG RAPAT PRIBADIMU</p>
        <h1 id="login-title">Masuk ke YeziMimo</h1>
        <p className="auth-description">Gunakan email dan kata sandi akun Supabase milikmu.</p>

        {!configuration.supabase.ready ? (
          <div className="auth-notice" role="status">
            <h2>Supabase belum dikonfigurasi</h2>
            <p>Tambahkan URL proyek dan publishable key agar autentikasi dapat digunakan.</p>
            <ol>
              <li>Buat atau pilih proyek Supabase.</li>
              <li>Salin <code>.env.example</code> menjadi <code>.env.local</code>.</li>
              <li>Isi <code>NEXT_PUBLIC_SUPABASE_URL</code> dan <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, lalu mulai ulang server lokal.</li>
              <li>Buat akun pengguna di Authentication → Users pada dashboard Supabase.</li>
            </ol>
            <p className="setup-missing">Variabel yang belum diisi: {configuration.supabase.missingVariables.join(", ")}</p>
          </div>
        ) : (
          <>
            {query.status === "signed-out" && (
              <p className="auth-success" role="status">Kamu sudah keluar dari akun.</p>
            )}
            {query.status === "registered" && (
              <p className="auth-success" role="status">Akun berhasil dibuat. Silakan masuk dengan email dan kata sandi kamu.</p>
            )}
            {query.error && errorMessages[query.error] && (
              <p className="auth-error" role="alert">{errorMessages[query.error]}</p>
            )}
            {query.setup === "required" && (
              <p className="auth-error" role="alert">Lengkapi konfigurasi Supabase untuk membuka halaman rapat.</p>
            )}
            <form className="auth-form" action={signIn}>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
              <label htmlFor="password">Kata sandi</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required />
              <button className="primary-button" type="submit">Masuk</button>
            </form>
          </>
        )}

        <p style={{ marginTop: "20px", fontSize: "13px", color: "#5b7169" }}>
          Belum punya akun?{" "}
          <Link href="/register" style={{ color: "#175c4c", fontWeight: 700, textDecoration: "underline" }}>
            Daftar di sini
          </Link>
        </p>
        <Link className="auth-home-link" href="/">Kembali ke beranda</Link>
      </section>
    </main>
  );
}
