# Panduan agen untuk YeziMimo

## Sumber keputusan

1. Baca `docs/prd.md`, `docs/features.md`, `docs/architecture.md`, dan `docs/backlog.md` sebelum mengubah perilaku produk.
2. Kerjakan hanya ID backlog yang ada di plan aktif. Jika implementasi perlu mengubah ruang lingkup, perbarui dokumen terkait pada pekerjaan yang sama.
3. `docs/plans/` adalah plan kerja Ralphex; checkbox di sana dikelola oleh Ralphex saat tugas selesai. Jangan menandai selesai tanpa implementasi yang sesuai.

## Batas produk MVP

- Rapat berlangsung di luar YeziMimo. Aplikasi menerima rekaman mikrofon atau unggahan audio; tidak membangun video call, bot Zoom/Meet, atau transkripsi langsung.
- Hasil AI adalah draf. Pengguna harus dapat mengedit transkrip dan notulen. Jangan menampilkan klaim bahwa hasil pasti akurat.
- Prioritaskan Bahasa Indonesia. Simpan transkrip asli terpisah dari draf notulen.
- Jangan membuat keputusan, penanggung jawab, atau tenggat yang tidak didukung transkrip. Jika informasi tidak ada, gunakan nilai kosong dan tampilkan kebutuhan peninjauan.

## Implementasi

- Gunakan Next.js App Router, TypeScript, Tailwind CSS, Supabase, dan Node worker sesuai `docs/architecture.md`.
- Pertahankan kunci OpenAI dan Supabase service role hanya di server/worker. Jangan kirim ke browser atau log.
- Bucket audio harus private. Setiap operasi baca/tulis/hapus harus memeriksa kepemilikan rapat; aktifkan RLS untuk tabel dan Storage.
- Validasi tipe, ukuran (maksimum 25 MB), dan format audio di client dan server. Penolakan server adalah otoritas akhir.
- Proses AI di worker dengan job yang dapat diulang tanpa menggandakan hasil. Simpan status dan pesan kesalahan yang aman untuk pengguna.
- Jangan gunakan data rapat asli dalam fixture, contoh, atau commit. Gunakan audio sintetis atau data yang izin penggunaannya jelas.
- Jaga `npm run lint` dan `npm run typecheck` berjalan tanpa kredensial layanan eksternal. Integrasi sungguhan diverifikasi setelah kredensial tersedia.

## Sebelum menyelesaikan tugas

- Pastikan implementasi sesuai acceptance criteria ID backlog terkait.
- Perbarui README atau dokumen desain ketika perintah, variabel lingkungan, skema, atau alur berubah.
- Laporkan keterbatasan yang belum terselesaikan secara spesifik; jangan mengklaim integrasi berfungsi jika belum dicoba dengan layanan sungguhan.
