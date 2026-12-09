# Plan aktif: B1.6 — Seleksi model ASR open-source self-hosted

**Status Orca: aktif, B1.6 saja.** Atas arahan pemilik pada 2026-12-09 setelah discovery [B1.5](../b1.5-discovery.md) selesai, B1.6 dibuka terbatas menggunakan **data sintetis atau benchmark publik berizin**. Otorisasi ini **tidak** mengubah status B0.9 (S02/S03 tetap `TERHALANG`), **tidak** membuka B1.7–B1.12, dan **tidak** mengizinkan pemrosesan data kesehatan/pasien nyata (`NO-GO`).

## Status dan batas

- B0.9: S01, S04, S05, S06 `LULUS`; S02 dan S03 tetap `TERHALANG`. Jangan mengubah status tersebut.
- B1.5: selesai (2026-12-09) pada [docs/b1.5-discovery.md](../b1.5-discovery.md); keputusan otoritas eksternal (privasi/hukum, organisasi, transfer lintas batas Supabase Northeast Asia Tokyo, dan review tenaga kesehatan) tetap `TERHALANG`.
- B0.10: uji lokal awal `Qwen3-ASR-0.6B` pada MEDISCO adalah kandidat awal, bukan hasil seleksi final B1.6.
- Cakupan B1.6: benchmark, evaluasi lisensi/compute/latensi/adaptasi, dan rekomendasi model dasar ASR open-source self-hosted. Tidak mengubah jalur produksi aplikasi (B1.8), tidak mengumpulkan data pasien nyata, dan tidak membangun korpus anotasi penuh (B1.7).

## Hasil dan acceptance criteria

- [ ] **AC1 — Kandidat dan lisensi:** bandingkan sekurangnya dua kandidat model ASR open-source yang mendukung Bahasa Indonesia dan lisensinya mengizinkan penggunaan serta fine-tuning/serving yang direncanakan; simpan bukti lisensi.
- [ ] **AC2 — Data uji berizin/sintetis:** gunakan hanya benchmark publik berizin atau audio sintetis dengan hak penggunaan jelas; jangan memakai rekaman pasien nyata.
- [ ] **AC3 — Ambang dan metrik lengkap:** tetapkan ambang penerimaan **sebelum** membaca hasil; laporkan WER/CER, recall istilah yang benar-benar disebut, substitusi/penghapusan, false insertion, latensi, kebutuhan memori/VRAM, throughput, dan estimasi biaya compute.
- [ ] **AC4 — Keputusan arsitektur model:** pilih model dasar, versi, format inferensi, teknik adaptasi/fine-tuning yang layak, kebutuhan CPU/GPU, bentuk serving privat, jalur penghentian/penggantian jalur uji lokal saat ini (tanpa API speech eksternal), dan prosedur rollback.
- [ ] **AC5 — Keterbatasan jujur:** jika hardware atau dataset pembanding yang layak belum tersedia, dokumentasikan penghambat (`TERHALANG`) dan keputusan yang masih terbuka; jangan menyatakan seleksi atau fine-tuning telah tervalidasi tanpa bukti.
- [ ] **AC6 — Verifikasi dan dokumentasi:** tentukan perintah verifikasi lokal/CI untuk service ASR dan perbarui `README.md` serta `docs/asr-roadmap.md` sesuai temuan aktual.

## Dokumen kerja

- Tiket eksekusi: [GitHub Issue #13](https://github.com/Hinsane5/YeziMimo/issues/13).
- Prasyarat selesai: [discovery B1.5](../b1.5-discovery.md) dan [plan B1.5](active-b1.5-discovery.md).
- Referensi teknis: [roadmap ASR](../asr-roadmap.md), [persiapan uji Qwen dasar](../asr-base-local-trial.md), dan [plan gabungan B1.5–B1.12](04-healthcare-and-self-hosted-asr.md) (hanya Task 2 yang aktif).

## Gerbang penutupan

Koordinator menutup checkbox hanya setelah tiap acceptance criterion memiliki bukti benchmark, lisensi, dan dokumentasi yang dapat ditinjau. Hasil `GAGAL` atau `TERHALANG` dicatat apa adanya. Penutupan B1.6 tidak otomatis membuka B1.7–B1.12 atau mengizinkan data kesehatan nyata (`NO-GO`).
