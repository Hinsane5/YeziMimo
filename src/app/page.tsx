import { getRuntimeConfiguration } from "@/lib/runtime-configuration";

export const dynamic = "force-dynamic";

const steps = [
  {
    number: "01",
    title: "Rekam atau unggah",
    description: "Gunakan mikrofon atau pilih rekaman rapat yang sudah tersimpan.",
  },
  {
    number: "02",
    title: "Tinjau transkrip",
    description: "Periksa teks hasil transkripsi dalam bahasa asli rekaman.",
  },
  {
    number: "03",
    title: "Rapikan notulen",
    description: "Edit ringkasan, keputusan, dan tindak lanjut sebelum dibagikan.",
  },
];

function StatusMark({ ready }: { ready: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`status-mark ${ready ? "status-mark-ready" : "status-mark-pending"}`}
    >
      {ready ? "✓" : "•"}
    </span>
  );
}

export default function Home() {
  const configuration = getRuntimeConfiguration();
  const isReady = configuration.supabase.ready && configuration.worker.ready;

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#beranda" aria-label="YeziMimo, beranda">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>yezi<span className="brand-soft">mimo</span></span>
        </a>
        <div className="topbar-note">
          <span className="topbar-dot" />
          <span>Asisten notulen rapat</span>
        </div>
        <a className="topbar-action" href="/login">Masuk <span aria-hidden="true">↗</span></a>
      </header>

      <section className="hero" id="beranda" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> CATATAN RAPAT, LEBIH RINGKAS</div>
          <h1 id="hero-title">Hadir di rapatnya.<br /><span>Notulennya, biar kami bantu.</span></h1>
          <p className="hero-description">
            Ubah rekaman rapat menjadi transkrip dan draf notulen yang mudah ditinjau.
            Kamu tetap memegang kendali untuk mengedit setiap hasilnya.
          </p>
          <a className="primary-link" href="#cara-kerja">
            Lihat cara kerja <span aria-hidden="true">↓</span>
          </a>
          <p className="hero-footnote">Rapat tetap berlangsung di tempatmu, bukan di YeziMimo.</p>
        </div>

        <aside className="status-card" aria-labelledby="status-title">
          <div className="card-orbit orbit-one" />
          <div className="card-orbit orbit-two" />
          <div className="status-card-content">
            <div className="status-card-topline">
              <span className="mini-label">STATUS LINGKUNGAN</span>
              <span className={`status-pill ${isReady ? "status-pill-ready" : ""}`}>
                <span className="status-pill-dot" />{isReady ? "Variabel lengkap" : "Setup diperlukan"}
              </span>
            </div>
            <div className="status-icon" aria-hidden="true">
              <span className="status-icon-wave"><i /><i /><i /><i /><i /></span>
            </div>
            <h2 id="status-title">{isReady ? "Konfigurasi tersedia" : "Satu langkah sebelum mulai"}</h2>
            <p className="status-intro">
              {isReady
                ? "Variabel layanan sudah diisi. Pemrosesan rapat akan tersedia setelah fitur berikutnya diimplementasikan."
                : "Tambahkan variabel layanan ke .env.local untuk menyiapkan fondasi aplikasi."}
            </p>
            <div className="service-list">
              <div className="service-row">
                <div className="service-name"><span className="service-symbol supabase-symbol">S</span><span>Supabase</span></div>
                <div className="service-state"><StatusMark ready={configuration.supabase.ready} />{configuration.supabase.ready ? "Terkonfigurasi" : "Belum terhubung"}</div>
              </div>
              <div className="service-row">
                <div className="service-name"><span className="service-symbol openai-symbol">✳</span><span>Pemrosesan AI</span></div>
                <div className="service-state"><StatusMark ready={configuration.worker.ready} />{configuration.worker.ready ? "Terkonfigurasi" : "Belum terhubung"}</div>
              </div>
            </div>
            {!isReady && (
              <div className="setup-hint" id="konfigurasi">
                <span className="setup-hint-icon" aria-hidden="true">i</span>
                <p>Salin .env.example menjadi .env.local, lalu isi kunci layanan di komputermu.</p>
              </div>
            )}
            {isReady && (
              <div className="setup-hint setup-hint-ready" id="konfigurasi">
                <span className="setup-hint-icon" aria-hidden="true">i</span>
                <p>Kunci rahasia tetap di server. Status ini hanya memeriksa keberadaan variabel, bukan koneksi layanan.</p>
              </div>
            )}
          </div>
          <div className="card-caption"><span className="caption-sparkle">✳</span> HASIL AI ADALAH DRAF UNTUK DITINJAU</div>
        </aside>
      </section>

      <section className="workflow" id="cara-kerja" aria-labelledby="workflow-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> ALUR YANG SEDERHANA</p>
            <h2 id="workflow-title">Dari percakapan ke catatan yang jelas.</h2>
          </div>
          <p className="section-aside">Setiap transkrip dan notulen bisa diperiksa serta diperbaiki sebelum digunakan.</p>
        </div>
        <div className="steps-grid">
          {steps.map((step) => (
            <article className="step-card" key={step.number}>
              <span className="step-number">{step.number}</span>
              <span className="step-arrow" aria-hidden="true">↗</span>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="#beranda">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <span>yezi<span className="brand-soft">mimo</span></span>
        </a>
        <p>Catatan yang baik dimulai dengan mendengarkan.</p>
        <span className="footer-version">FONDASI MVP · B0.0</span>
      </footer>
    </main>
  );
}
