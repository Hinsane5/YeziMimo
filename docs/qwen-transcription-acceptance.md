# Penerimaan uji transkripsi Qwen lokal (B0.10)

Kriteria ini berlaku **hanya** untuk uji transkripsi rapat umum dengan Qwen3-ASR-0.6B lokal, bukan penerimaan MVP lama S01–S06 atau B1.8 produksi. Nilai `LULUS`, `GAGAL`, atau `TERHALANG` berdasarkan aplikasi dan model yang benar-benar dijalankan. Simpan audio/acuan/hasil rinci pada lokasi privat; jangan taruh isi, token, atau kunci dalam Git, log, atau prompt Orca.

## Prasyarat dan prosedur

1. Catat commit, versi/hash model, host/compute, versi runtime, tanggal, reviewer, dan lokasi bukti privat. Pastikan service hanya mendengar pada loopback, memakai token antarlayanan, dan worker tidak mempunyai jalur panggilan OpenAI atau fallback.
2. Terapkan migrasi B0.10 pada proyek Supabase uji setelah 10 migrasi lama. Siapkan dua akun uji berbeda. Periksa bucket private, RLS, dan kepemilikan audio. Masukkan rahasia langsung pada `.env.local` atau secret store, tanpa menampilkannya.
3. Siapkan minimal satu audio sintetis Bahasa Indonesia untuk uji teknis. Untuk penilaian kualitas, siapkan tiga rekaman berizin: bersih 5–15 menit dan ≤25 MB, multi pembicara, serta kurang jernih. Buat transkrip acuan manual sebelum melihat keluaran model. Jangan gunakan data pasien nyata.
4. Jalankan service, web, dan worker. Dari akun pertama, buat rapat dan unggah/rekam audio. Catat status hingga transkrip siap; periksa bahwa tidak ada notulen atau job ringkasan baru.
5. Simpan edit transkrip, muat ulang, dan bandingkan dengan `raw_transcript` secara privat. Dari akun kedua, coba akses baca, audio, edit, dan hapus milik akun pertama. Uji audio salah format/ukuran serta service mati atau menolak permintaan, lalu retry setelah pulih.
6. Hitung WER terhadap acuan manual dengan `node scripts/wer.mjs <acuan.txt> <hasil-asr.txt>` dari file privat; catat S/D/I/N dan WER per kondisi. Jangan menganggap lulus hanya dari tes alat WER sintetis.

| ID | Kriteria penerimaan | Status awal |
| --- | --- | --- |
| T01 | Service lokal melakukan inferensi **nyata** pada audio sintetis/berizin dengan model dari SSD; identitas model, durasi, dan keberhasilan/kegagalan tercatat tanpa isi audio/transkrip dalam log. | TERHALANG: runtime inferensi dan compute belum diverifikasi. |
| T02 | Melalui UI akun pertama, unggah/rekam → job → Qwen → transkrip mentah yang dapat ditinjau; status jelas, tidak ada notulen palsu/job ringkasan/panggilan OpenAI. | TERHALANG: service dan worker baru belum ada. |
| T03 | Raw transcript tetap utuh saat pengguna menyunting; edit bertahan setelah refresh; lease lama tidak menimpa hasil dan retry tidak menggandakan job aktif. | TERHALANG: alur aplikasi baru belum dijalankan. |
| T04 | Akun kedua tidak dapat membaca, mengunduh, menyunting, atau menghapus rapat/audio akun pertama; bucket private dan RLS bekerja pada layanan uji. | TERHALANG untuk UI: dua akun login 2/2 dan isolasi Supabase SDK lulus, tetapi alur halaman aplikasi belum diuji. |
| T05 | Format/ukuran salah ditolak; service gagal/timeout/unauthorized menghasilkan pesan aman, mempertahankan audio, dan retry pemilik dapat berhasil setelah service pulih tanpa fallback eksternal. | TERHALANG: service/worker baru belum ada. |
| T06 | Tiga rekaman berizin dengan acuan manual dinilai terpisah; WER bersih dan per kondisi dicatat apa adanya tanpa mengarang akurasi. | TERHALANG: rekaman dan acuan manual belum lengkap. |

T01–T05 dapat diuji dengan audio sintetis. T06 dan keputusan kualitas tetap `TERHALANG` sampai rekaman dan acuan berizin tersedia. Hasil lulus tes unit, lint, typecheck, atau migrasi lokal hanya bukti pendukung; tidak menutup kriteria end-to-end.

**Kesiapan 2026-10-14:** service role key dan bucket private diverifikasi melalui permintaan baca ke proyek uji tanpa mencetak rahasia. Dua akun sintetis di proyek itu berhasil login melalui Supabase Auth; kredensialnya hanya disimpan di berkas privat lokal di luar repo. Pemilik melaporkan migrasi B0.10 berhasil; koordinator memanggil RPC baru dengan ID job acak yang tidak ada dan menerima `false` tanpa galat. Pada PostgreSQL 17 sementara, 85/85 tes lokal lulus, termasuk migrasi/lease/no-summary. Ini belum menyelesaikan T01–T06.

**Bukti isolasi layanan uji:** akun pertama membuat rapat dan mengunggah WAV sintetis ke bucket private. Akun pertama dapat mengunduhnya; akun kedua tidak menerima baris rapat atau audio dan tidak dapat mengubah maupun menghapus rapat melalui RPC. Audio dan rapat uji dihapus sesudah pemeriksaan. Semua pemeriksaan boolean berhasil; ID, email, token, dan isi audio tidak dicatat di repo. T04 tetap terbuka sampai percobaan yang sama melalui UI dan akses langsung URL detail diperiksa.
