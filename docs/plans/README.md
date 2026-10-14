# Urutan plan Orca

**Plan aktif:** [Penerimaan MVP B0.9](active-mvp-acceptance.md). Cakupan aktif adalah B0.9 serta temuan B0.7 dan B0.8 yang telah ditambahkan ke plan itu pada 2026-10-13 dan kini telah diperbaiki secara lokal. Gerbang penerimaan B0.9 masih `TERHALANG`. Plan [domain kesehatan dan ASR mandiri](04-healthcare-and-self-hosted-asr.md) masih antre; jangan mulai B1.5–B1.12 sebelum S01–S06 benar-benar diuji, hasilnya dicatat, dan tidak ada kriteria `TERHALANG`.

Pengguna memilih model dasar Qwen3-ASR-0.6B untuk **uji lokal awal**; [catatan persiapan](../asr-base-local-trial.md) merekam artefak dan hasil eksperimen. Catatan ini tidak mengaktifkan B1.6/B1.8 atau mengubah status B0.9.

Plan di `completed/` adalah riwayat implementasi MVP, bukan pekerjaan yang boleh dibuka ulang tanpa memperbarui plan aktif. Checkbox plan aktif diperbarui koordinator Orca berdasarkan bukti pekerjaan, termasuk hasil uji yang gagal atau terhalang. Checklist yang sudah dicentang pada plan lama tidak membuktikan integrasi B0.9 lulus.

Jika B0.9 menemukan bug pada pekerjaan B0.0–B0.8, koordinator mencatat temuan dan menambahkan ID backlog terkait beserta acceptance criteria ke plan aktif **sebelum** menugaskan perbaikan. Jangan menyisipkan perbaikan produk ke tugas verifikasi tanpa memperbarui ruang lingkup. Setelah semua S01–S06 diuji, koordinator meninjau hasil serta dependensi, lalu memperbarui penunjuk plan aktif ini sebelum memulai plan berikutnya. Kegagalan yang memengaruhi penggunaan aman harus ditangani sebelum fitur domain dibuka untuk data nyata.
