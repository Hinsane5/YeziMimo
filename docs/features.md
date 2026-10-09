# Fitur YeziMimo

Dokumen ini menjelaskan perilaku MVP. ID F mengacu ke [PRD](prd.md); ID B mengacu ke [backlog](backlog.md).

## F01 — Akun dan daftar rapat

- Pengguna masuk dengan email dan kata sandi melalui Supabase Auth, lalu melihat hanya rapat miliknya.
- Daftar menampilkan judul, tanggal, status, dan waktu dibuat; urutan terbaru dahulu.
- Permintaan tanpa sesi diarahkan ke halaman masuk. Data pengguna lain tidak boleh terbaca meski ID rapat diketahui.

## F02 — Kelola rapat

- Pengguna membuat rapat dengan judul wajib dan tanggal rapat.
- Detail rapat menampilkan audio, status, transkrip, dan notulen jika tersedia.
- Menghapus rapat membersihkan object audio privat terlebih dahulu, lalu melalui RPC owner-scoped menghapus baris rapat dan jobs/hasil terkait melalui cascade. RPC juga menjadwalkan penghapusan ulang path audio setelah 27 jam untuk menangani token unggah dan sesi TUS yang sudah terbit. Jika pembersihan awal atau transaksi penghapusan gagal, rapat tetap tersedia agar penghapusan dapat dicoba lagi. Tampilkan konfirmasi sebelum menghapus.

## F03 — Rekam atau unggah audio

- Tombol mulai/berhenti merekam memakai mikrofon browser; tampilkan durasi dan status izin mikrofon.
- Pengguna dapat mendengarkan rekaman sebelum mengunggahnya.
- Alternatifnya, pengguna memilih file MP3, M4A, WAV, atau WebM. Dukungan format rekaman browser dipilih memakai `MediaRecorder.isTypeSupported()`.
- Rekaman atau file dikirim langsung ke private Storage dengan unggahan yang dapat dilanjutkan untuk file besar. Setelah unggahan berhasil, aplikasi membuat job pemrosesan.
- File dibatasi 25 MB agar sesuai batas API transkripsi yang dipilih. Validasi dilakukan di client dan server.

## F04 — Status pemrosesan

- Status yang terlihat: menunggu, transkripsi, pembuatan notulen, siap, gagal.
- Halaman dapat dimuat ulang tanpa kehilangan status.
- Kegagalan menampilkan alasan singkat yang aman dan tombol coba lagi untuk transkripsi atau draf; retry transkripsi mengantrekan ulang job yang sama, bukan membuat rapat atau job aktif ganda.

## F05 — Transkrip

- Tampilkan teks hasil transkripsi dalam bahasa rekaman; MVP memprioritaskan Bahasa Indonesia.
- Pengguna dapat mengedit dan menyimpan teks. Simpan nilai mentah hasil provider terpisah dari revisi pengguna agar perbandingan tetap mungkin.
- Jika transkrip diedit setelah notulen dibuat, simpan penanda bahwa draf perlu dibuat ulang; tampilkan peringatan dan jangan otomatis menimpa notulen atau suntingan pengguna.

## F06 — Draf notulen

- Isi: ringkasan singkat, daftar keputusan, dan daftar tindak lanjut (tugas, penanggung jawab bila disebut, tenggat bila disebut).
- Setiap keputusan/tindak lanjut menyimpan petikan pendukung dari transkrip untuk memudahkan verifikasi.
- Nilai yang tidak disebutkan tetap kosong, bukan ditebak.
- Hasil diberi label "Draf — periksa sebelum digunakan".

## F07 — Edit dan unduh

- Pengguna bisa mengubah ringkasan, keputusan, bukti transkrip, tugas, penanggung jawab, dan tenggat; keputusan atau tindak lanjut dapat ditambah atau dihapus.
- Perubahan tetap tersimpan setelah refresh.
- Simpan revisi melalui jalur server yang memeriksa sesi dan kepemilikan rapat.
- Unduh notulen milik sendiri sebagai Markdown atau teks UTF-8 dengan judul, tanggal, ringkasan, keputusan, bukti, dan tindak lanjut.

## F08 — Penanganan masalah

- Tolak format/ukuran yang salah sebelum dan sesudah unggah.
- Tangani mikrofon ditolak, jaringan terputus, provider gagal, dan audio tanpa percakapan yang dapat dikenali dengan pesan yang dapat dipahami.
- Kegagalan transkripsi atau ringkasan tidak membocorkan kunci API atau rincian internal.

## Setelah MVP

| ID | Fitur | Alasan ditunda |
| --- | --- | --- |
| F09 | Label pembicara otomatis | Perlu model diarization dan evaluasi identitas pembicara. |
| F10 | Transkrip langsung | Perlu alur realtime yang berbeda dari pemrosesan file. |
| F11 | Audio >25 MB | Perlu kompresi/pemecahan dengan penggabungan yang menjaga konteks. |
| F12 | Ekspor PDF/DOCX | MVP cukup dengan format yang mudah diedit. |
| F13 | Rapat/video call di dalam aplikasi | Produk dan infrastruktur komunikasi terpisah. |
