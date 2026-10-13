# Panduan agen untuk YeziMimo

## Sumber keputusan

1. Baca `docs/prd.md`, `docs/features.md`, `docs/architecture.md`, dan `docs/backlog.md` sebelum mengubah perilaku produk.
2. Plan aktif ditunjuk oleh `docs/plans/README.md`. Kerjakan hanya ID backlog yang tercantum di plan aktif. Jika temuan memerlukan ID lain, koordinator perbarui plan dan dokumen terkait sebelum mendelegasikan implementasi.
3. Orca mengoordinasikan pekerjaan: satu agen koordinator memegang urutan, dependensi, keputusan gerbang, integrasi, dan laporan akhir; agen pekerja menangani tugas terbatas yang diberikan koordinator. Gunakan alur orchestration Orca untuk tugas yang diawasi. Jangan membuat pekerja mengubah file yang sama secara bersamaan.
4. Koordinator memperbarui checkbox di `docs/plans/` hanya setelah menerima bukti yang sesuai acceptance criteria. Hasil `GAGAL` atau `TERHALANG` harus dicatat apa adanya; jangan mengubahnya menjadi selesai atau lulus berdasarkan lint/typecheck saja.
5. Sebelum membuat worktree pekerja, pastikan commit dasar berisi dokumen plan dan aturan terbaru. Perubahan lokal yang belum di-commit tidak otomatis tersedia di worktree lain. Jangan commit, reset, atau menimpa perubahan milik orang lain tanpa meninjaunya.

## Batas produk MVP

- Rapat berlangsung di luar YeziMimo. Aplikasi menerima rekaman mikrofon atau unggahan audio; tidak membangun video call, bot Zoom/Meet, atau transkripsi langsung.
- Hasil AI adalah draf. Pengguna harus dapat mengedit transkrip dan notulen. Jangan menampilkan klaim bahwa hasil pasti akurat.
- Prioritaskan Bahasa Indonesia. Simpan transkrip asli terpisah dari draf notulen.
- Jangan membuat keputusan, penanggung jawab, atau tenggat yang tidak didukung transkrip. Jika informasi tidak ada, gunakan nilai kosong dan tampilkan kebutuhan peninjauan.
- Fitur kesehatan masih roadmap. Semua hasil rapat tim kesehatan dan konsultasi pasien–dokter adalah draf untuk ditinjau tenaga kesehatan; jangan menghasilkan diagnosis, dosis/terapi, atau klaim sebagai rekam medis resmi.
- Pertahankan transkrip ASR mentah secara terpisah dari koreksi manusia. Kamus istilah hanya petunjuk; jangan menyisipkan istilah yang tidak terdengar atau menimpa transkrip mentah secara diam-diam.

## Roadmap ASR dan data domain

- Kode MVP saat ini memakai OpenAI File Transcription API. Target DX adalah model ASR open-source yang di-host dan di-fine-tune sendiri; jangan menyatakan target sudah berjalan sebelum migrasi kode, deployment, dan acceptance selesai.
- Saat mengimplementasikan B1.8 dan seterusnya, jangan mengirim audio ke API speech-to-text pihak ketiga, dan jangan menambahkan fallback diam-diam ke provider tersebut. Jika service internal gagal, job gagal dengan pesan aman dan dapat dicoba lagi.
- Model teks ringkasan terpisah dari ASR. Ikuti keputusan B1.5 sebelum mengirim transkrip kesehatan ke model eksternal.
- Jangan menggunakan data nyata pasien atau audio konsultasi pada fixture, contoh, log, atau commit. Gunakan data sintetis, terde-identifikasi, atau data berizin sesuai gate backlog.
- Profil rapat profesional dan profil konsultasi adalah alur berbeda. Konsultasi memerlukan atribusi pihak, kontrol akses, consent/pemberitahuan, retensi, penghapusan, serta review profesional tersendiri.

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
