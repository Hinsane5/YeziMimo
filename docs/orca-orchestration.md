# Panduan koordinator Orca untuk YeziMimo

**Status 2026-12-09:** Penerimaan B0.9 ditutup **parsial** (S01, S04, S05, S06 `LULUS`; S02, S03 tetap `TERHALANG`), [B0.10 uji transkripsi Qwen](plans/completed/04-qwen-transcription-trial.md) adalah riwayat terpisah (T01–T05 `LULUS`, T06 `TERHALANG`), dan discovery [B1.5](b1.5-discovery.md) telah selesai (keputusan otoritas eksternal tetap `TERHALANG`). Atas arahan pemilik pada 2026-12-09, **plan aktif saat ini hanya B1.6 seleksi model ASR** ([active-b1.6-asr-selection.md](plans/active-b1.6-asr-selection.md)) dengan data sintetis/publik berizin. B1.7–B1.12 dan pemrosesan data kesehatan nyata (`NO-GO`) tetap belum boleh didispatch sebelum pemilik memperbarui [penunjuk plan](plans/README.md). Rahasia, audio, dan transkrip berizin tidak masuk prompt Orca.

## Tugas koordinator

Koordinator memegang satu tujuan: menyelesaikan ID backlog yang ditunjuk oleh [plan aktif](plans/README.md), mengumpulkan bukti penerimaan, dan melaporkan hasil sebenarnya. Baca `AGENTS.md`, PRD, fitur, arsitektur, backlog, plan aktif, serta panduan penerimaan sebelum dispatch. Gunakan panduan `orca skills get orchestration` dan `orca skills get orca-cli` dari CLI Orca yang dipakai pada sesi tersebut sebelum menjalankan koordinasi.

Sebelum memulai pekerja, periksa status Git dan pastikan dokumen terbaru ada di commit dasar yang akan dipakai worktree. Jangan menghapus atau memasukkan perubahan lokal orang lain ke commit tanpa meninjaunya. Jika baseline belum tersedia di worktree pekerja, berhenti pada persiapan dan laporkan kondisinya.

Setiap tugas pekerja harus menyebut ID backlog, hasil konkret, file/komponen yang boleh diubah, dependensi, batas data dan keamanan, serta bukti yang membuktikan selesai. Berikan satu pemilik untuk tiap area/file pada saat yang sama. Jalankan tugas independen secara paralel hanya bila tidak berbagi file atau keputusan. Koordinator meninjau hasil, menggabungkan perubahan yang diterima, menjalankan validasi relevan, memperbarui status plan, dan mencatat hal yang belum teruji.

Untuk B0.9, pekerjaan persiapan lingkungan dan data dapat dibagi, tetapi S01–S06 harus dijalankan dengan layanan sungguhan dan rekaman berizin. Pekerja tidak boleh menerima kredensial, audio, atau transkrip nyata melalui prompt Orca. Jika sumber daya itu tidak tersedia, catat kriteria sebagai `TERHALANG` dengan alasan dan langkah yang diperlukan. Jangan mengganti bukti integrasi dengan hasil lint, typecheck, atau tes tiruan.

## Kesiapan Orca dan eksperimen ASR, 2026-10-14

Runtime Orca pada host ini terhubung, repo YeziMimo terdaftar, dan checkout utama `main` dikenali sebagai worktree Orca. Panduan CLI yang sesuai runtime dapat dibaca dengan `orca skills get orca-cli` dan `orca skills get orchestration`. Koordinator memeriksa ulang dengan `orca status --json`, `orca repo list --json`, serta `orca worktree current --json` pada sesi kerja baru.

Checkout utama masih memiliki perubahan lokal yang belum di-commit. Jangan membuat worktree pekerja dengan asumsi perubahan itu tersedia pada commit dasar. Tinjau setiap file, siapkan commit yang memang disetujui dan diperlukan, lalu periksa isi worktree baru sebelum dispatch. Tidak ada pekerja ASR yang didispatch hanya karena repo dan model SSD tersedia.

Pengguna memilih model dasar Qwen3-ASR-0.6B untuk uji lokal awal. Hasil Colab, artefak SSD, dan prasyarat layanan ada di [persiapan uji Qwen dasar](asr-base-local-trial.md). Uji B0.10 selesai terbatas, sedangkan B0.9 dan B1.5–B1.7 tetap terbuka/terhalang. Karena belum ada plan aktif, jangan dispatch pekerjaan sebelum pemilik memperbarui `docs/plans/README.md` dan menetapkan scope serta bukti penerimaan.

Setelah B0.9 dinilai, koordinator meninjau kegagalan dan keputusan gerbang sebelum mengaktifkan B1.5. Tugas B1.5 adalah discovery serta keputusan alur data; jangan mendelegasikan implementasi ASR B1.8 atau profil konsultasi sebelum dependensinya selesai. Keputusan privasi, organisasi, dan klinis harus berasal dari pihak berwenang, bukan dibuat oleh agen.

## Prompt awal untuk agen koordinator

> Kamu adalah koordinator Orca untuk YeziMimo. Baca `AGENTS.md`, `docs/prd.md`, `docs/features.md`, `docs/architecture.md`, `docs/backlog.md`, `docs/plans/README.md`, plan aktif, dan `docs/manual-acceptance.md`. Gunakan orchestration Orca untuk tugas pekerja yang diawasi, sesuai panduan CLI Orca pada sesi ini. Mulai hanya dari ID backlog di plan aktif. Periksa status Git dan kesesuaian commit dasar sebelum membuat worktree; jangan menimpa perubahan lokal. Bagi tugas menjadi paket kecil dengan target, kepemilikan file, dependensi, batas data, dan bukti penerimaan. Pantau hasil tiap pekerja, tinjau serta integrasikan hasilnya, lalu catat status `LULUS`, `GAGAL`, atau `TERHALANG` berdasarkan bukti. Jangan mengklaim integrasi atau pilot kesehatan siap tanpa pengujian dan persetujuan yang disyaratkan. Laporkan hasil per ID backlog, bukti, dan penghambat yang masih ada.
