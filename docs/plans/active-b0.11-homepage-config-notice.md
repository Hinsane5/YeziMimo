# Plan aktif: B0.11 — Hapus banner diagnostik konfigurasi dari beranda

**Status Orca: aktif.** Pemilik meminta pada 2026-12-17 agar banner tentang variabel yang belum tersedia dihapus dari UI beranda.

## Scope

- Hapus banner beranda yang muncul saat konfigurasi belum lengkap dan menampilkan nama variabel lingkungan yang hilang serta kebutuhan token worker.
- Pertahankan pemeriksaan konfigurasi server serta perilaku autentikasi/worker yang sudah ada.
- Jangan tampilkan nilai rahasia atau detail konfigurasi server kepada pengguna.

## Acceptance criteria

- [ ] Saat konfigurasi belum lengkap, banner yang ditunjuk pemilik tidak lagi dirender di halaman beranda.
- [ ] Beranda tidak menampilkan daftar `missingVariables` atau nama token worker; status setup umum boleh tetap terlihat.
- [ ] Pemeriksaan konfigurasi server dan error aman untuk setup yang belum lengkap tetap berfungsi.

## Dokumen kerja

- Backlog: [B0.11](../backlog.md).
- Perilaku fitur: [B0.11](../features.md#b011--status-konfigurasi-di-halaman-beranda).
- Tiket eksekusi: [GitHub Issue #20](https://github.com/Hinsane5/YeziMimo/issues/20) (`ready-for-agent`).

## Gerbang penutupan

Koordinator menutup checkbox setelah diff menunjukkan banner beserta daftar nama variabel/token tidak lagi dirender, sementara pemeriksaan server tidak berubah. Catat hasil validasi dan keterbatasan yang belum diperiksa apa adanya.
