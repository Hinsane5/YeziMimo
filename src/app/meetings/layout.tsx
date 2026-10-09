import Link from "next/link";
import { requireVerifiedUser } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export const dynamic = "force-dynamic";

export default async function MeetingsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireVerifiedUser();

  return (
    <main className="private-shell">
      <header className="private-topbar">
        <Link className="brand" href="/meetings" aria-label="YeziMimo, daftar rapat">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <span>yezi<span className="brand-soft">mimo</span></span>
        </Link>
        <div className="account-controls">
          <span className="account-email">{user.email ?? "Akun terverifikasi"}</span>
          <form action={signOut}><button className="quiet-button" type="submit">Keluar</button></form>
        </div>
      </header>
      {children}
    </main>
  );
}
