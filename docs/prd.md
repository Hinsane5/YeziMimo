# PRD — YeziMimo MVP

## Ringkasan

YeziMimo membantu peserta rapat membuat notulen dari rekaman audio. Pengguna mengunggah file atau merekam lewat mikrofon browser, lalu menerima transkrip dan draf notulen yang dapat diedit. Rapatnya sendiri berlangsung di luar YeziMimo.

## Masalah dan pengguna

Menulis notulen sambil mengikuti rapat membuat poin penting mudah terlewat. Menyalin ulang rekaman secara manual memakan waktu. Pengguna utama adalah mahasiswa, anggota organisasi, dan tim kecil yang membutuhkan catatan keputusan dan tindak lanjut setelah rapat.

## Tujuan MVP

1. Mengubah audio rapat berbahasa Indonesia menjadi transkrip yang bisa diperiksa.
2. Menghasilkan draf notulen berisi ringkasan, keputusan, dan tindak lanjut yang merujuk pada isi transkrip.
3. Menyimpan rapat secara privat dan memungkinkan pemilik memperbaiki hasil sebelum mengunduhnya.

## Di luar ruang lingkup MVP

- Menyelenggarakan rapat suara/video di YeziMimo.
- Bot yang masuk otomatis ke Zoom, Google Meet, atau layanan lain.
- Menangkap audio tab atau sistem operasi secara otomatis.
- Teks langsung saat rapat berlangsung dan label pembicara otomatis.
- Kolaborasi beberapa editor dalam satu rapat.
- Jaminan akurasi transkrip atau notulen tanpa tinjauan manusia.

## Alur utama

1. Pengguna masuk, membuat rapat, dan memberi judul/tanggal.
2. Pengguna memilih rekam mikrofon atau unggah file audio. Sebelum merekam, UI mengingatkan untuk meminta persetujuan peserta rapat.
3. Audio masuk ke private Storage; rapat berstatus `queued`, `transcribing`, `summarizing`, `ready`, atau `failed`.
4. Worker mengambil audio, membuat transkrip, lalu membuat draf notulen terstruktur.
5. Pengguna meninjau dan mengedit transkrip serta notulen, kemudian mengunduh Markdown/teks.
6. Pengguna dapat menghapus rapat beserta audio dan hasilnya.

## Kebutuhan fungsional

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| F01 | Akun pribadi dan daftar rapat milik pengguna | Wajib |
| F02 | Buat, lihat, dan hapus rapat | Wajib |
| F03 | Rekam mikrofon dan unggah audio berformat yang didukung | Wajib |
| F04 | Validasi ukuran maksimum 25 MB dan status pemrosesan | Wajib |
| F05 | Transkrip berbahasa asli rekaman dan dapat diedit | Wajib |
| F06 | Draf notulen: ringkasan, keputusan, tindak lanjut | Wajib |
| F07 | Simpan revisi dan unduh notulen | Wajib |
| F08 | Status gagal yang jelas dan aksi coba lagi | Wajib |
| F09 | Label pembicara dan pencarian lintas rapat | Setelah MVP |

Perilaku detail dan kasus tepi ada di [features.md](features.md).

## Kebutuhan nonfungsional

- Akses data dan audio hanya untuk pemilik; bucket Storage private dan RLS aktif.
- Kunci API tidak pernah dikirim ke browser. Tidak ada audio/transkrip pribadi dalam log aplikasi.
- UI responsif pada laptop dan HP; mikrofon berjalan pada `localhost` atau HTTPS.
- Pekerjaan AI diproses di luar request web agar unggahan dan halaman tetap responsif.
- Gagalnya satu job tidak menghilangkan rekaman atau hasil edit yang sudah tersimpan.

## Kriteria sukses MVP

Pengujian penerimaan dilakukan dengan sekurangnya tiga rekaman berbahasa Indonesia yang disetujui pemiliknya: rapat bersih, rapat dengan dua pembicara, dan audio kurang jernih. Simpan transkrip acuan manual untuk membandingkan hasil.

| ID | Kriteria terukur |
| --- | --- |
| S01 | Pengguna dapat menyelesaikan alur buat rapat → rekam/unggah → transkrip → edit → unduh tanpa mengubah kode atau database secara manual. |
| S02 | Untuk rekaman bersih 5–15 menit dan ukuran ≤25 MB, transkrip Bahasa Indonesia memiliki word error rate (WER) ≤25% terhadap transkrip acuan manual. Audio kurang jernih dilaporkan terpisah. |
| S03 | Pada tiga rekaman uji, setiap keputusan dan tindak lanjut di draf notulen dapat ditunjuk ke isi transkrip; tidak ada keputusan, penanggung jawab, atau tenggat yang dibuat tanpa dasar. |
| S04 | Pengguna lain tidak dapat melihat, mengunduh, mengubah, atau menghapus rapat/audio milik pengguna pertama. |
| S05 | File lebih besar dari 25 MB atau format yang tidak didukung ditolak dengan pesan yang dapat dipahami; kegagalan provider ditampilkan sebagai status gagal dan bisa dicoba lagi. |
| S06 | Pengguna dapat memperbaiki transkrip dan notulen, memuat ulang halaman, lalu melihat hasil edit yang sama. |

S02 adalah target kualitas untuk demonstrasi, bukan janji untuk semua aksen dan kondisi audio. Catat hasil aktual dan penyebab bila target tidak tercapai.

## Asumsi dan ketergantungan

- Pengembang menyediakan proyek Supabase dan kunci OpenAI; penggunaan layanan tersebut dapat menimbulkan biaya.
- Rekaman rapat yang panjang mungkin melewati batas 25 MB API transkripsi. MVP menolak file yang melewati batas; kompresi/pemecahan audio adalah pengembangan berikutnya.
- Browser meminta izin mikrofon. Kualitas suara dan format rekaman dapat berbeda antar browser.
- Pengguna memiliki izin untuk merekam dan memproses percakapan peserta.
