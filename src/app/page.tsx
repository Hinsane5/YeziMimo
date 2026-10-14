import { getRuntimeConfiguration } from "@/lib/runtime-configuration";

export const dynamic = "force-dynamic";

const steps = [
  {
    number: "01",
    title: "Unggah atau rekam audio",
    description: "Pilih rekaman rapat atau gunakan mikrofon untuk menyiapkan audio.",
  },
  {
    number: "02",
    title: "Buat draf transkrip",
    description: "Alur uji meneruskan audio ke service Qwen untuk transkripsi.",
  },
  {
    number: "03",
    title: "Tinjau dan edit",
    description: "Periksa draf transkrip sebelum digunakan; uji ini belum membuat notulen.",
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
          <span>Uji transkripsi saja</span>
        </div>
        <a className="topbar-action" href="/login">Masuk <span aria-hidden="true">↗</span></a>
      </header>

      <section className="hero" id="beranda" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> UJI QWEN · TRANSKRIPSI SAJA</div>
          <h1 id="hero-title">Ubah audio menjadi<br /><span>transkrip untuk ditinjau.</span></h1>
          <p className="hero-description">
            Unggah atau rekam audio rapat untuk alur uji transkripsi Qwen. Hasilnya berupa draf
            transkrip yang bisa diperiksa dan diedit; uji ini belum membuat ringkasan atau notulen.
          </p>
          <a className="primary-link" href="#cara-kerja">
            Lihat alur uji <span aria-hidden="true">↓</span>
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
            <h2 id="status-title">{isReady ? "Variabel tersedia" : "Setup diperlukan"}</h2>
            <p className="status-intro">
              {isReady
                ? "Variabel wajib terisi. Status ini belum memeriksa koneksi worker, service Qwen, atau inferensi model."
                : "Lengkapi konfigurasi Supabase dan token service Qwen di lingkungan server."}
            </p>
            <div className="service-list">
              <div className="service-row">
                <div className="service-name"><span className="service-symbol supabase-symbol">S</span><span>Supabase</span></div>
                <div className="service-state"><StatusMark ready={configuration.supabase.ready} />{configuration.supabase.ready ? "Variabel lengkap" : "Variabel kurang"}</div>
              </div>
              <div className="service-row">
                <div className="service-name"><span className="service-symbol">Q</span><span>Worker Qwen ASR</span></div>
                <div className="service-state"><StatusMark ready={configuration.worker.ready} />{configuration.worker.ready ? "Variabel lengkap" : "Variabel kurang"}</div>
              </div>
            </div>
            {!isReady && (
              <div className="setup-hint" id="konfigurasi">
                <span className="setup-hint-icon" aria-hidden="true">i</span>
                <p>
                  Variabel yang belum tersedia: {[...configuration.supabase.missingVariables, ...configuration.worker.missingVariables].join(", ")}.
                  Worker memerlukan SUPABASE_SERVICE_ROLE_KEY dan QWEN_ASR_SERVICE_TOKEN; QWEN_ASR_URL memakai alamat loopback secara default.
                </p>
              </div>
            )}
            {isReady && (
              <div className="setup-hint setup-hint-ready" id="konfigurasi">
                <span className="setup-hint-icon" aria-hidden="true">i</span>
                <p>Nilai rahasia tetap di server. Status ini hanya memeriksa keberadaan variabel, bukan koneksi layanan atau model.</p>
              </div>
            )}
          </div>
          <div className="card-caption"><span className="caption-sparkle">✳</span> TRANSKRIP ADALAH DRAF UNTUK DITINJAU</div>
        </aside>
      </section>

      <section className="workflow" id="cara-kerja" aria-labelledby="workflow-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> ALUR YANG SEDERHANA</p>
            <h2 id="workflow-title">Dari audio ke transkrip yang bisa diperiksa.</h2>
          </div>
          <p className="section-aside">Uji ini hanya menghasilkan transkrip; hasilnya tetap perlu ditinjau dan dapat diedit.</p>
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
        <p>Audio masuk, transkrip draf untuk ditinjau.</p>
        <span className="footer-version">UJI B0.10 · TRANSKRIPSI SAJA</span>
      </footer>
    </main>
  );
}
