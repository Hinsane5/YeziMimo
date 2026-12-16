# Backlog YeziMimo

Urutan B0 adalah MVP. Nomor menunjukkan urutan dan dependensi, bukan status. Kriteria produk ada di [PRD](prd.md#kriteria-sukses-mvp); detail perilaku ada di [features](features.md).

| ID | Pekerjaan | Hasil yang dapat diperiksa | Dependensi | Plan |
| --- | --- | --- | --- | --- |
| B0.0 | Fondasi Next.js, TypeScript, Tailwind, lint/typecheck, `.env.example` | App lokal terbuka; perintah validasi berjalan tanpa kredensial | — | 01 |
| B0.1 | Supabase Auth dan proteksi halaman | Pengguna bisa masuk/keluar; halaman privat memerlukan sesi | B0.0 | 01 |
| B0.2 | Skema rapat/jobs, RLS, dan daftar/detail rapat | Pemilik membuat/melihat/menghapus rapat; pengguna lain ditolak | B0.1 | 01 |
| B0.3 | Rekam mikrofon dan pilih file | Rekaman bisa diputar sebelum unggah; izin mikrofon ditangani | B0.0 | 02 |
| B0.4 | Unggah audio private dan validasi | MP3/M4A/WAV/WebM ≤25 MB tersimpan; format/ukuran salah ditolak | B0.2, B0.3 | 02 |
| B0.5 | Worker, job, dan transkripsi | Job diproses, status bertahan setelah refresh, transkrip tersimpan | B0.4 | 02 |
| B0.6 | Pembuatan draf notulen | Ringkasan, keputusan, tugas, dan bukti transkrip tersimpan; nilai tak diketahui kosong | B0.5 | 02 |
| B0.7 | Edit dan ekspor | Revisi bertahan setelah refresh; unduhan Markdown/teks benar | B0.6 | 03 |
| B0.8 | Kegagalan, retry, dan penghapusan tuntas | Job gagal bisa dicoba ulang; penghapusan membersihkan data/file | B0.5–B0.7 | 03 |
| B0.9 | Verifikasi penerimaan dengan layanan sungguhan | S01–S06 dinilai dengan contoh audio dan hasil dicatat | B0.0–B0.8, kredensial layanan | [Ditutup parsial: S01/S04/S05/S06 LULUS; S02/S03 TERHALANG](plans/active-mvp-acceptance.md) |
| B0.10 | Uji terbatas transkripsi Qwen dasar melalui aplikasi, tanpa OpenAI | Audio sintetis/berizin diproses oleh service privat Qwen3-ASR-0.6B; transkrip mentah dan edit terpisah; status, retry, isolasi, serta bukti uji T01–T06 dicatat tanpa membuat notulen | B0.4, B0.5, B0.8, proyek Supabase uji; tidak menggantikan gerbang B0.9 | [Ditutup; T01–T05 LULUS, T06 TERHALANG](plans/completed/04-qwen-transcription-trial.md) |
| B0.11 | Hapus banner diagnostik konfigurasi dari halaman beranda | Beranda tidak lagi menampilkan banner yang menyebut nama variabel lingkungan yang belum tersedia atau kebutuhan token worker; pemeriksaan konfigurasi server tetap berlaku | B0.0 | [Aktif](plans/active-b0.11-homepage-config-notice.md) · [Issue #20](https://github.com/Hinsane5/YeziMimo/issues/20) |

**Perubahan tujuan uji 2026-10-14:** pemilik memilih B0.10 sebagai uji aplikasi transkripsi saja tanpa OpenAI. B0.9 tetap `TERHALANG` sebagai penerimaan MVP lama; S01–S06 tidak diubah menjadi lulus atau diam-diam diganti. B0.10 bukan implementasi B1.8 dan tidak membuka data kesehatan, fine-tuning, atau pilot.

## Setelah MVP: ASR mandiri dan domain kesehatan

Pekerjaan DX belum diimplementasikan dan tidak mengubah status B0.0–B0.9. Gerbang B0.9 tetap belum terpenuhi penuh untuk roadmap domain. Uji terbatas B0.10 (2026-10-14) memakai model dasar lokal tanpa memilih model produksi, fine-tuning, atau mengaktifkan B1.5–B1.8.

Catatan eksperimen 2026-10-14: pengguna memilih model dasar Qwen3-ASR-0.6B untuk uji lokal awal karena checkpoint fine-tuned memburuk pada MEDISCO/test. [Persiapan model](asr-base-local-trial.md) mendukung B0.10, bukan penerimaan B1.6/B1.8.

**Pembaruan 2026-12-09:** discovery dokumenter **B1.5 selesai** ([b1.5-discovery.md](b1.5-discovery.md); keputusan otoritas eksternal tetap `TERHALANG`, data kesehatan nyata tetap `NO-GO`). Atas arahan pemilik pada 2026-12-09, **B1.6 saja** dibuka untuk benchmark/seleksi model ASR memakai data sintetis/publik berizin ([plan B1.6](plans/active-b1.6-asr-selection.md)). S02/S03 B0.9 tetap `TERHALANG`; B1.7–B1.12 dan pilot tetap tertutup.

| ID | Pekerjaan | Hasil yang dapat diperiksa | Dependensi | Plan |
| --- | --- | --- | --- | --- |
| B1.0 | Label pembicara otomatis | Label dan segmen pembicara dapat ditinjau pada contoh multi pembicara | MVP stabil | [Aktif: B1.0](plans/active-b1.0-speaker-labels.md) · [Issue #8](https://github.com/Hinsane5/YeziMimo/issues/8) |
| B1.1 | Audio >25 MB melalui kompresi/pemecahan | Durasi lebih panjang (hingga 100 MB) diproses tanpa kehilangan urutan/konteks | Kebutuhan durasi panjang terbukti | [Aktif: B1.1](plans/active-b1.1-large-audio.md) · [Issue #9](https://github.com/Hinsane5/YeziMimo/issues/9) |
| B1.2 | Pencarian rapat dan ekspor PDF/DOCX | Arsip dapat dicari dan format ekspor tambahan tervalidasi | MVP stabil | [Selesai 2026-12-09 (unit-tested)](https://github.com/Hinsane5/YeziMimo/issues/10) · [Issue #10](https://github.com/Hinsane5/YeziMimo/issues/10) |
| B1.3 | Transkripsi langsung | Kebutuhan realtime tervalidasi dan arsitektur realtime disetujui | Discovery tersendiri (selesai 2026-12-09) | [Aktif: B1.3](plans/active-b1.3-realtime-transcription.md) · [Discovery](b1.3-discovery.md) · [Issue #11](https://github.com/Hinsane5/YeziMimo/issues/11) |
| B1.4 | Rapat di dalam aplikasi | Produk panggilan suara/video memiliki keputusan scope tersendiri | Discovery tersendiri (selesai 2026-12-09) | [Aktif: B1.4](plans/active-b1.4-in-app-calls.md) · [Discovery](b1.4-discovery.md) · [ADR 0002](adr/0002-in-app-audio-video-calls-webrtc-private-signaling.md) · [Issue #12](https://github.com/Hinsane5/YeziMimo/issues/12) |
| B1.5 | Discovery domain, data-flow, dan gerbang privasi | Petakan rapat tim kesehatan serta konsultasi pasien–dokter; pihak, akses, tujuan, consent/pemberitahuan, retensi, penghapusan, vendor, transfer data, dan tinjauan organisasi/profesional tercatat; putuskan apakah teks transkrip boleh dikirim ke model eksternal untuk ringkasan | B0.9 (parsial; discovery B1.5 saja diizinkan pemilik 2026-12-09, S02/S03 tetap TERHALANG) | [Selesai 2026-12-09](plans/active-b1.5-discovery.md) · [Discovery](b1.5-discovery.md) · [Issue #1](https://github.com/Hinsane5/YeziMimo/issues/1) |
| B1.6 | Seleksi model ASR open-source self-hosted | Benchmark kandidat Bahasa Indonesia; pilih model dasar, lisensi, kebutuhan GPU/CPU, latency, deployment, fine-tuning, dan jalur penghentian API transkripsi eksternal | B1.5 (selesai); dibuka terbatas 2026-12-09 atas arahan pemilik (data sintetis/berizin saja) | [Aktif: B1.6 saja](plans/active-b1.6-asr-selection.md) · [Issue #13](https://github.com/Hinsane5/YeziMimo/issues/13) |
| B1.7 | Dataset dan pipeline anotasi berizin | Korpus train/validation/test terpisah; audio dan transkrip memiliki hak/izin jelas; istilah medis ditinjau tenaga kesehatan; data sensitif tidak masuk repo/log | B1.5, B1.6 | 04 |
| B1.8 | Layanan ASR mandiri dan baseline fine-tuning | Worker mengirim audio hanya ke layanan privat yang dioperasikan proyek; model/version dan hasil tercatat; fallback tidak memakai speech-to-text API eksternal | B1.6, B1.7 | 04 |
| B1.9 | Kamus istilah dan review kandidat | Istilah baku/alias diberi sumber dan scope; adaptasi model mengurangi kesalahan tanpa menambah istilah yang tidak diucapkan; raw transcript tetap utuh | B1.8 | 04 |
| B1.10 | Template rapat tim kesehatan | Draf konferensi kasus/serah-terima memiliki kutipan, atribusi, dan batas klinis; ditinjau tenaga kesehatan | B1.5, B1.9 | 04 |
| B1.11 | Alur konsultasi pasien–dokter | Template membedakan pernyataan pasien/tenaga kesehatan; dokter memeriksa hasil; tidak ada diagnosis/terapi hasil inferensi atau klaim rekam medis resmi | B1.5, B1.9, B1.10 | 04 |
| B1.12 | Evaluasi dan pilot domain kesehatan | Recall istilah, WER/CER, substitusi, penghapusan, false insertion, dukungan bukti, privasi, dan hasil review ahli dicatat; hanya data uji yang disetujui dipakai | B1.7–B1.11 | 04 |

### Gate data untuk backlog domain

- Jangan mulai pilot memakai rekaman konsultasi pasien–dokter atau rapat kesehatan nyata sebelum B1.5 disetujui pemilik sistem dan pihak berwenang yang relevan.
- Jangan menyimpan data pasien, transkrip, atau audio berizin di Git. Dataset hanya berada di storage privat yang akses, retensi, dan penghapusannya ditetapkan.
- B1.8 mengganti API transkripsi eksternal untuk audio dengan layanan ASR privat terpilih (saat ini runtime MVP lokal memakai Qwen3-ASR-0.6B loopback tanpa `OPENAI_API_KEY`, tetapi seleksi model produksi tetap di B1.6). Model teks ringkasan adalah alur data terpisah (saat ini runtime MVP memakai Ollama lokal loopback sesuai [ADR 0001](adr/0001-no-openai-api-private-ai-paths.md)); sesuai [discovery B1.5](b1.5-discovery.md), pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga tetap `TERHALANG` sampai tinjauan privasi, kontrak/DPA, dan persetujuan organisasi selesai.
- Ambang kualitas istilah harus ditetapkan sebelum membuka hasil benchmark. Laporan memisahkan term recall dari false insertion agar kamus tidak sekadar mendorong model menyisipkan kata.
