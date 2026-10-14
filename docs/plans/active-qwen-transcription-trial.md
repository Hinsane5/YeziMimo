# Plan aktif: uji transkripsi Qwen lokal (B0.10)

## Keputusan dan batas

Pemilik mengubah tujuan uji pada 2026-10-14: gunakan model dasar Qwen3-ASR-0.6B di `/Volumes/HowSSD/Model/qwen3` untuk mencoba transkripsi melalui aplikasi YeziMimo, tanpa OpenAI API. Ini percobaan rapat umum dengan audio sintetis atau berizin, **hanya transkrip**. Jangan membuat notulen palsu, memanggil API transkripsi/teks eksternal, memakai data pasien nyata, atau mengaktifkan B1.5–B1.8. Model belum dipilih untuk produksi. B0.9/S01–S06 lama tetap `TERHALANG`.

Alur yang dituju: browser pengguna → Storage Supabase private → Node worker dengan lease → service Qwen yang hanya mendengar pada loopback dan memerlukan token antarlayanan → model lokal → `raw_transcript` → tampilan/edit transkrip. `edited_transcript` tidak boleh menimpa hasil mentah. Penyelesaian transkripsi tidak mengantrekan atau menjalankan job notulen. Jika service mati, timeout, atau menolak audio, job menggunakan kegagalan aman dan retry owner-scoped yang sudah ada. Tidak ada fallback.

## Paket pekerjaan dan kepemilikan

| Paket | Cakupan file | Dependensi | Hasil konkret | Bukti penerimaan |
| --- | --- | --- | --- | --- |
| B0.10-SVC | `services/qwen-asr/**` dan tes service saja | Plan ini sudah di-commit; artefak model lokal; data sintetis | Service privat, autentikasi token, validasi audio, identitas model, error aman, instruksi lingkungan Python | Tes input/auth/format; inferensi model sungguhan pada audio sintetis bila compute/dependensi tersedia; log tanpa isi audio/transkrip |
| B0.10-JOB | `scripts/worker.ts`, `src/lib/worker/**`, migrasi SQL baru, tes worker/RPC yang terkait | Kontrak service disepakati; tidak menulis area SVC/UI | Worker hanya memanggil service lokal; penyelesaian transkripsi tanpa notulen; lease/idempotensi/retry tetap berlaku | Tes worker/RPC lokal, bukti tidak ada request OpenAI, fungsi penyelesaian baru menolak lease lama dan menjaga raw/edit |
| B0.10-UI | `src/app/meetings/**`, `src/lib/meetings/validation.ts`, tes UI/status yang terkait | Status penyelesaian JOB disepakati; tidak menulis area SVC/JOB | Status dan halaman transkrip saja jelas; notulen/ekspor/retry notulen tidak dipresentasikan sebagai hasil uji | Tes status/tampilan dan pemeriksaan manual setelah aplikasi tersedia |
| B0.10-HOME | `src/app/page.tsx`, `src/lib/runtime-configuration.ts`, `tests/runtime-configuration.test.ts` | Kontrak konfigurasi JOB sudah dikomit; tidak menulis area SVC/JOB/UI | Beranda menjelaskan uji transkrip saja dan melaporkan kebutuhan token Qwen, bukan kunci OpenAI/notulen | Tes kesiapan konfigurasi tanpa membuka nilai rahasia; lint/typecheck |
| B0.10-INT | Koordinator: dokumen, integrasi, validasi, lembar hasil | SVC, JOB, UI selesai ditinjau; Supabase uji; rahasia privat; dua akun; audio sintetis/berizin | Migrasi baru diterapkan pada proyek uji, web/worker/service berjalan, T01–T06 diuji | [Lembar penerimaan B0.10](../qwen-transcription-acceptance.md) dengan bukti nyata atau alasan `TERHALANG` |

Pekerja tidak menerima kunci, audio, atau transkrip berizin melalui prompt Orca. Jangan buat dua pekerja mengubah file yang sama bersamaan. Koordinator meninjau dan mengintegrasikan setiap hasil; tiap commit menyebut B0.10.

## Gerbang dan status

- [ ] Service Qwen dapat menginferensi audio sintetis sungguhan pada host SSD dengan versi model dan waktu yang dicatat; tes tiruan tidak cukup.
- [ ] Worker, migrasi, dan UI transkrip saja lolos tes lokal relevan, lint, typecheck, serta review tanpa jalur OpenAI/fallback.
- [ ] Proyek Supabase uji memiliki migrasi tambahan B0.10; dua akun uji, kunci service role privat, serta audio sintetis atau berizin dan acuan manual tersedia. Kunci yang pernah dikirim di chat harus dimasukkan langsung ke `.env.local` oleh pemilik; jangan mengulanginya dalam prompt atau log.
- [ ] T01–T06 dinilai dengan alur aplikasi nyata dan bukti privat. Tandai `GAGAL` atau `TERHALANG` apa adanya; jangan menyebut B0.10 terintegrasi/lulus hanya dari lint atau tes tiruan.

Gerbang B0.9 tidak berubah. Setelah uji B0.10, koordinator dan pemilik memutuskan langkah berikutnya secara eksplisit; tidak ada aktivasi otomatis B1.5–B1.8.

**Kesiapan 2026-10-14:** dua akun sintetis berhasil dibuat dan login Supabase Auth 2/2. Kunci server yang dimasukkan pemilik langsung ke `.env.local` dapat membaca proyek uji dan bucket private tanpa nilai rahasia dicetak. Migrasi B0.10 dilaporkan berhasil oleh pemilik; RPC baru terhubung dan menolak job acak yang tidak ada. Tes lokal Node/PostgreSQL 17 lulus 85/85; bukti ini belum menutup checkbox inferensi atau alur aplikasi.
