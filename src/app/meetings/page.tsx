import Link from "next/link";

export default function MeetingsPage() {
  return (
    <section className="private-content" aria-labelledby="meetings-title">
      <p className="eyebrow"><span className="eyebrow-line" /> AREA PRIBADI</p>
      <h1 id="meetings-title">Ruang rapatmu</h1>
      <div className="private-empty-state">
        <span className="empty-state-icon" aria-hidden="true">✳</span>
        <h2>Daftar rapat sedang disiapkan</h2>
        <p>Setelah fitur rapat tersedia, rapat yang kamu buat akan muncul di sini.</p>
        <Link className="text-link" href="/">Kembali ke beranda <span aria-hidden="true">↗</span></Link>
      </div>
    </section>
  );
}
