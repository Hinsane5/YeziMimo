# Plan: Fondasi YeziMimo (B0.0–B0.2)

## Overview

Bangun fondasi web, autentikasi, skema data, dan halaman rapat sesuai `docs/prd.md`, `docs/features.md`, `docs/architecture.md`, serta `AGENTS.md`. Repository sudah berisi dokumentasi; pertahankan semua file tersebut. Plan ini harus dapat divalidasi secara statis tanpa kredensial Supabase. Jangan membuat hasil integrasi palsu atau menandai kriteria penerimaan layanan eksternal sebagai terverifikasi.

## Validation Commands

- `npm run lint`
- `npm run typecheck`

### Task 1: B0.0 — Siapkan aplikasi Next.js

- [x] Buat aplikasi Next.js App Router, TypeScript, dan Tailwind di root repository tanpa menimpa dokumen yang ada.
- [x] Sediakan script `dev`, `build`, `lint`, `typecheck`, dan `worker` pada `package.json`; script worker boleh berupa entrypoint awal yang jelas sampai B0.5.
- [x] Buat halaman awal yang menjelaskan alur YeziMimo dan status konfigurasi bila variabel layanan belum tersedia.
- [x] Tambahkan `.env.example` untuk seluruh variabel pada arsitektur dan pastikan rahasia tidak masuk Git.
- [x] Perbarui README dengan cara instal dependensi dan menjalankan aplikasi lokal sesuai implementasi nyata.

### Task 2: B0.1 — Autentikasi dan halaman privat

- [x] Integrasikan Supabase Auth email/kata sandi untuk Next.js dengan sesi yang terbaca di server dan browser.
- [x] Buat halaman masuk/keluar dan lindungi halaman daftar/detail rapat dari pengguna tanpa sesi.
- [x] Pastikan aksi server menggunakan identitas terverifikasi, bukan `owner_id` yang dikirim browser.
- [x] Tampilkan panduan setup yang jelas ketika proyek Supabase belum dikonfigurasi; lint dan typecheck tetap lulus.

### Task 3: B0.2 — Skema, RLS, dan daftar rapat

- [x] Tambahkan migrasi SQL untuk `meetings` dan `jobs`, indeks yang dibutuhkan, constraint status, serta kebijakan RLS sesuai arsitektur.
- [x] Buat kebijakan private Storage untuk jalur file milik pengguna dan dokumentasikan pembuatan bucket.
- [x] Buat halaman daftar, buat, dan detail rapat; hanya pemilik yang boleh membaca/mengubah/menghapus.
- [x] Sediakan penghapusan data rapat awal; penghapusan file audio terkait dilengkapi pada B0.8.
- [x] Perbarui dokumentasi setup Supabase dan skema bila implementasi mengubah rancangan.
