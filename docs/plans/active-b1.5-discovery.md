# Plan aktif: B1.5 — Discovery domain, alur data, dan gerbang privasi

**Status Orca: selesai (2026-12-09).** Seluruh AC1–AC6 discovery dokumenter telah dipenuhi pada [docs/b1.5-discovery.md](../b1.5-discovery.md) (termasuk konfirmasi pemilik bahwa proyek Supabase berada di region Northeast Asia / Tokyo). Keputusan yang memerlukan otoritas eksternal tetap tercatat `TERHALANG`, penggunaan data kesehatan nyata tetap `NO-GO`, dan S02/S03 B0.9 tetap `TERHALANG`. Atas arahan pemilik pada 2026-12-09, plan aktif beralih ke **B1.6 saja** ([active-b1.6-asr-selection.md](active-b1.6-asr-selection.md)); B1.7–B1.12 tetap antre.

## Status dan batas

- B0.9: S01, S04, S05, S06 `LULUS`; S02 dan S03 tetap `TERHALANG` karena tiga rekaman berizin dan acuan manual tidak tersedia sesuai arahan pemilik. Jangan mengubah status tersebut.
- B0.10: uji transkripsi Qwen lokal, bukan pemilihan model produksi atau migrasi aplikasi B1.8.
- Cakupan B1.5: discovery dan dokumentasi. Tidak ada implementasi fitur, benchmark model, pengumpulan dataset, fine-tuning, atau pilot.
- Jangan memproses rekaman atau transkrip kesehatan nyata. Gunakan deskripsi alur dan data sintetis saja.
- Jangan mengklaim kepatuhan hukum, privasi, institusi, atau klinis tanpa bukti dan tinjauan dari pihak berwenang.

## Tujuan

Petakan alur data secara terpisah untuk (1) rapat umum MVP, (2) rapat tim kesehatan seperti konferensi kasus/serah-terima, dan (3) konsultasi pasien–dokter. Identifikasi keputusan, pemilik keputusan, bukti yang tersedia, serta hal yang belum diketahui sebelum pekerjaan roadmap berikutnya dipertimbangkan.

## Hasil dan acceptance criteria

- [x] **AC1 — Peta alur:** dokumentasikan tujuan, peserta/peran, sumber audio, transkrip ASR mentah, revisi manusia, draf notulen, log/metadata, penyimpanan, pemroses/model, akses, lokasi/transfer, retensi, dan penghapusan. Tandai setiap atribut `diketahui`, `perlu dikonfirmasi`, atau `belum diputuskan`; jangan menyamakan rapat tim kesehatan dengan konsultasi. *(Bukti: [b1.5-discovery.md](../b1.5-discovery.md) Bagian 2–4, 2026-12-09.)*
- [x] **AC2 — Jejak keputusan:** untuk setiap kebijakan atau keputusan, catat pemilik yang berwenang, sumber/bukti, status review, dan tanggal. Jika belum ada pihak atau bukti yang dapat menetapkan keputusan, biarkan sebagai pertanyaan terbuka; jangan mengubahnya menjadi persetujuan. *(Bukti: [b1.5-discovery.md](../b1.5-discovery.md) Bagian 6 `D-B1.5-01` s.d. `D-B1.5-09`; keputusan otoritas eksternal tetap `TERHALANG`/`belum diputuskan`, 2026-12-09.)*
- [x] **AC3 — Model teks dan vendor:** petakan jalur aktual transkrip ke model pembuat notulen pada implementasi sekarang berdasarkan kode dan konfigurasi, lalu pisahkan dari target ASR mandiri. Catat apakah teks boleh dikirim ke model eksternal, syaratnya, atau kebutuhan jalur privat; keputusan yang memerlukan otoritas eksternal tetap `TERHALANG` sampai ditinjau. *(Bukti: [b1.5-discovery.md](../b1.5-discovery.md) Bagian 1 & 5, [ADR 0001](../adr/0001-no-openai-api-private-ai-paths.md); pengiriman transkrip kesehatan ke model teks eksternal tetap `TERHALANG`, 2026-12-09.)*
- [x] **AC4 — Kontrol data:** catat kebutuhan pemberitahuan/persetujuan, kontrol akses, retensi/penghapusan, audit, penanganan insiden, vendor, hosting, dan transfer untuk masing-masing profil. Catat kontrol yang ada versus yang belum dirancang; jangan menganggap infrastruktur lokal otomatis memenuhi kebutuhan. *(Bukti: [b1.5-discovery.md](../b1.5-discovery.md) Bagian 3, 4, & 5.2, 2026-12-09.)*
- [x] **AC5 — Gerbang go/no-go:** tetapkan daftar persetujuan dan bukti yang diperlukan sebelum pilot, termasuk tinjauan privasi/keamanan dan profesional kesehatan yang sesuai. Sampai seluruh otorisasi terkait dibuktikan, status penggunaan data kesehatan nyata adalah `NO-GO`. *(Bukti: [b1.5-discovery.md](../b1.5-discovery.md) Bagian 7; status data kesehatan nyata: `NO-GO`, 2026-12-09.)*
- [x] **AC6 — Konsistensi dokumentasi dan batas scope:** selaraskan pernyataan status/rute sistem saat ini pada dokumen aktif yang relevan (README, PRD, fitur, arsitektur, penerimaan, backlog, roadmap, dan panduan koordinator) berdasarkan kode/config yang diperiksa; pertahankan catatan historis bertanggal. Hasil B1.5 tidak mengubah status S01–S06, tidak mengaktifkan B1.6–B1.12, dan tidak memilih model ASR, dataset, atau vendor final. *(Bukti: penyelarasan `README.md`, `docs/prd.md`, `docs/features.md`, `docs/architecture.md`, `docs/manual-acceptance.md`, `docs/backlog.md`, `docs/domain-expansion.md`, `docs/asr-roadmap.md`, `docs/orca-orchestration.md`, dan `AGENTS.md`, 2026-12-09.)*

## Dokumen kerja

- Hasil discovery utama: [docs/b1.5-discovery.md](../b1.5-discovery.md).
- Spec dan tiket eksekusi: [GitHub issue #1](https://github.com/Hinsane5/YeziMimo/issues/1) (`ready-for-agent`, `documentation`).
- Sumber backlog: [B1.5](../backlog.md#setelah-mvp-asr-mandiri-dan-domain-kesehatan).
- Konteks domain: [perluasan domain](../domain-expansion.md), [roadmap ASR](../asr-roadmap.md), dan [peta glossary](../../GLOSSARY-MAP.md).
- Plan gabungan B1.5–B1.12 tetap antre di [04-healthcare-and-self-hosted-asr.md](04-healthcare-and-self-hosted-asr.md); hanya Task 1 yang terkait dengan discovery ini dan tidak boleh dipakai untuk mengaktifkan task berikutnya.

## Gerbang penutupan

Koordinator menutup checkbox hanya setelah tiap acceptance criterion memiliki dokumen/bukti yang bisa ditinjau. Catat keputusan tertunda sebagai `TERHALANG` beserta pihak/bukti yang diperlukan. Penutupan B1.5 bukan persetujuan pilot dan bukan izin untuk memulai B1.6; scope berikutnya memerlukan pembaruan plan aktif dan pemeriksaan gerbang B0.9.
