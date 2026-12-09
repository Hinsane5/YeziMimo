# Urutan plan Orca

**Plan aktif: tidak ada.** Uji terbatas B0.10 ditutup pada 2026-12-09 setelah T01–T05 LULUS; T06 tetap `TERHALANG` atas arahan pemilik. [Plan selesai B0.10](completed/04-qwen-transcription-trial.md) dan [lembar penerimaan](../qwen-transcription-acceptance.md) menyimpan bukti. [Penerimaan MVP lama B0.9](active-mvp-acceptance.md) tetap `TERHALANG` dan terbuka; uji B0.10 tidak menggantikan S01–S06. Plan [domain kesehatan dan ASR mandiri](04-healthcare-and-self-hosted-asr.md) masih antre; jangan mulai B1.5–B1.12 sebelum dependensi B0.9 dan gerbangnya ditinjau.

Pengguna memilih model dasar Qwen3-ASR-0.6B untuk **uji lokal awal**; [catatan persiapan](../asr-base-local-trial.md) merekam artefak dan hasil eksperimen. B0.10 adalah percobaan transkripsi saja, bukan seleksi B1.6 atau implementasi B1.8.

Plan di `completed/` adalah riwayat implementasi/uji yang ditutup, termasuk status `TERHALANG` yang tetap terbuka pada kriterianya. Pekerjaan baru harus menunggu pemilik memperbarui penunjuk plan dan scope. Checklist yang sudah dicentang pada plan lama tidak membuktikan integrasi B0.9 lulus.

Jika B0.9 menemukan bug pada pekerjaan B0.0–B0.8, koordinator mencatat temuan dan menambahkan ID backlog terkait beserta acceptance criteria ke plan aktif **sebelum** menugaskan perbaikan. Jangan menyisipkan perbaikan produk ke tugas verifikasi tanpa memperbarui ruang lingkup. Setelah semua S01–S06 diuji, koordinator meninjau hasil serta dependensi, lalu memperbarui penunjuk plan aktif ini sebelum memulai plan berikutnya. Kegagalan yang memengaruhi penggunaan aman harus ditangani sebelum fitur domain dibuka untuk data nyata.
