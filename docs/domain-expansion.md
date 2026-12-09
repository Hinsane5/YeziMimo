# Perluasan domain: kesehatan dan istilah medis

## Status

Dokumen ini adalah arah produk dan backlog setelah MVP, bukan fitur kesehatan yang sudah tersedia. YeziMimo saat ini memproses rapat umum. Pada 2026-12-09, B1.5 dibuka untuk discovery dokumenter saja; penerimaan B0.9 tetap parsial (S01/S04/S05/S06 `LULUS`, S02/S03 `TERHALANG`). Lihat [plan aktif](plans/active-b1.5-discovery.md); B1.6–B1.12 dan pilot tetap menunggu gerbang.

## Sasaran perluasan

Produk yang dituju mencakup **notulen rapat tim kesehatan** dan **catatan konsultasi pasien–dokter** dari rekaman setelah percakapan. Implementasinya bertahap; alur konsultasi menjadi fitur tersendiri setelah gerbang privasi, keamanan, dan tinjauan tenaga kesehatan.

| Profil | Contoh penggunaan | Batas penggunaan |
| --- | --- | --- |
| Rapat tim kesehatan | Konferensi kasus, rapat tim klinis, dan serah-terima | Draf mencatat diskusi, keputusan yang disebut, pertanyaan terbuka, dan tindak lanjut. Bukan rekam medis resmi, diagnosis, atau rekomendasi terapi otomatis. |
| Konsultasi pasien–dokter | Catatan setelah percakapan pasien dengan tenaga kesehatan | Atribusikan pernyataan pasien dan tenaga kesehatan secara terpisah. Draf bukan rekam medis resmi dan tidak boleh menyimpulkan diagnosis, dosis, alergi, hasil pemeriksaan, atau rencana terapi. |

Pengguna membawa rekaman, menerima transkrip dan **draf** catatan, lalu dokter meninjau dan menyimpan revisi. Produk membantu dokumentasi percakapan, bukan menggantikan penilaian klinis.

## Cara menangani istilah medis yang jarang

Istilah khusus dapat mencakup nama penyakit/obat/prosedur, singkatan klinis, istilah spesialisasi, dan nama organisasi. Dukungan yang direncanakan:

1. Pengguna memilih profil rapat tim kesehatan atau konsultasi, lalu spesialisasi yang relevan.
2. Kamus berisi bentuk baku, alias/ejaan alternatif, panduan pengucapan bila diperlukan, bahasa, kategori, sumber, serta siapa yang meninjau entri. Kamus harus dimiliki atau diotorisasi pemilik/organisasi; jangan menyatukan kamus privat antar pengguna tanpa dasar dan kontrol yang jelas.
3. Layanan ASR privat menggunakan mekanisme adaptasi yang cocok untuk model open-source terpilih, misalnya lexicon/decoding bias atau fine-tuning yang telah dievaluasi. Daftar dibatasi pada istilah yang relevan untuk profil dan rekaman itu.
4. Hasil transkripsi tetap disimpan sebagai transkrip mentah. Sistem dapat menampilkan kandidat istilah yang mungkin salah dengar atau memiliki ejaan alternatif, beserta potongan sumber/waktu bila tersedia.
5. Dokter menerima, memperbaiki, atau menolak kandidat. Perubahan yang disetujui masuk ke revisi transkrip terpisah dan meninggalkan jejak asal/review.

Petunjuk istilah bukan bukti bahwa sebuah kata benar-benar diucapkan. Jangan memasukkan istilah ke transkrip hanya karena ada di kamus. Ukur dua sisi kualitas: istilah yang benar tertangkap dan false insertion (istilah yang muncul padahal tidak terdengar). Jika audio tidak cukup jelas, tandai untuk ditinjau dan jangan menebak.

Implementasi awal MVP sempat memakai API transkripsi eksternal (OpenAI), yang dokumentasinya menjelaskan bahwa prompt/kata kunci hanya petunjuk dan dapat mendorong istilah yang tidak diucapkan — ini menjadi alasan untuk mengukur false insertion. Sejak 2026-12-09, runtime aktif memakai service lokal loopback `Qwen3-ASR-0.6B` tanpa `OPENAI_API_KEY` (adapter OpenAI lama tidak terhubung), namun itu baru kandidat uji lokal awal: B1.6 memilih model open-source produksi yang di-host sendiri, dan B1.9 membandingkan metode adaptasi istilah pada model terpilih. Lihat [panduan transkripsi OpenAI](https://developers.openai.com/api/docs/guides/speech-to-text) hanya sebagai referensi historis perilaku prompt API eksternal.

## Perilaku template

### Rapat tim kesehatan

Template dapat mengatur ringkasan diskusi, pertanyaan terbuka, keputusan yang benar-benar dinyatakan, dan tindak lanjut profesional dengan penanggung jawab/tenggat hanya bila disebut. Setiap keputusan/tindak lanjut menyertakan kutipan persis dari transkrip. Template tidak mengubah diskusi menjadi rekam medis pasien, menyimpulkan diagnosis, mengusulkan pengobatan, atau mengisi data klinis yang tidak terdengar.

### Konsultasi pasien–dokter

Catatan membedakan informasi yang dilaporkan pasien dari hal yang dinyatakan atau dicatat tenaga kesehatan. Template dapat menyediakan bagian seperti keluhan yang disebut, riwayat yang dinyatakan, pertanyaan pasien, penjelasan klinisi, dan tindak lanjut yang secara eksplisit dibicarakan. Sistem tidak menyimpulkan diagnosis, dosis, alergi, hasil pemeriksaan, atau rencana terapi. Dokter memeriksa dan memutuskan apakah informasi yang telah diverifikasi akan dimasukkan ke rekam medis pada sistem yang berwenang.

Kedua profil menandai hasil sebagai draf yang memerlukan tinjauan tenaga kesehatan. Istilah, fakta, keputusan, pemilik, dan tenggat yang tidak jelas tidak boleh dilengkapi dengan tebakan.

Persetujuan untuk merekam perlu ditangani sebelum perekaman dan dicatat sesuai alur produk, tetapi UI tidak boleh menyiratkan bahwa tombol persetujuan saja menjamin pemenuhan semua persyaratan. Akses catatan konsultasi tidak boleh otomatis sama dengan akses pemilik rapat MVP; B1.5 harus menetapkan model pihak, peran, dan otorisasi sebelum pilot.

## Gerbang privasi, keamanan, dan penggunaan

Sebelum pilot memakai data nyata, backlog B1.5 harus menetapkan pihak pengendali/pemroses, tujuan dan dasar pemrosesan, pemberitahuan/persetujuan yang sesuai konteks, minimisasi data, akses organisasi, masa retensi, prosedur penghapusan, penanganan insiden, lokasi dan transfer data, serta persyaratan kontrak dengan penyedia AI dan hosting. ASR target di-host dan dioperasikan sendiri, tetapi hosting mandiri saja tidak memenuhi seluruh persyaratan. Pada runtime 2026-12-09, teks transkrip dikirim ke **Ollama lokal loopback** (bukan OpenAI Notes API; lihat [ADR 0001](adr/0001-no-openai-api-private-ai-paths.md) dan [discovery B1.5](b1.5-discovery.md)), namun pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga mana pun tetap `TERHALANG` dan menjalankan model secara lokal saja belum membuktikan kepatuhan data kesehatan. Kunci API pribadi atau host lokal pengembang tidak cukup untuk membuktikan bahwa penggunaan suatu institusi memenuhi kewajibannya.

Data kesehatan merupakan kategori data pribadi spesifik dalam UU Pelindungan Data Pribadi. Penggunaan kesehatan juga perlu ditinjau terhadap aturan rekam medis dan kesehatan yang berlaku; fitur ini belum dirancang atau dinilai sebagai sistem rekam medis elektronik. Aturan, putusan, kebijakan institusi, dan syarat penyedia dapat berubah atau bergantung pada konteks; minta tinjauan privasi/regulasi untuk lingkungan dan alur yang benar-benar akan dipakai.

Referensi awal untuk penemuan kebutuhan, bukan pernyataan kepatuhan:

- [UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi — JDIH BPK](https://peraturan.bpk.go.id/Details/229798/uu-no-27-)
- [UU No. 17 Tahun 2023 tentang Kesehatan — JDIH BPK](https://peraturan.bpk.go.id/Details/258028/uu-no-17-tahun-2023)
- [Permenkes No. 24 Tahun 2022 tentang Rekam Medis — JDIH BPK](https://peraturan.bpk.go.id/Details/245544/permenkes-no-24-tahun-2022)
- [Kontrol data API OpenAI](https://developers.openai.com/api/docs/guides/your-data) dan [panduan transkripsi](https://developers.openai.com/api/docs/guides/speech-to-text)

Sebelum pilot, periksa kembali teks dan status aturan pada sumber resmi, termasuk perubahan dan putusan pengujian. Jangan menaruh rekaman, transkrip, atau identitas pasien nyata ke repo, fixture, log, atau laporan publik.

## Gerbang go/no-go pilot

Pilot domain tidak dimulai hanya karena template atau kamus sudah bekerja. Syarat minimal:

- B0.9 untuk alur umum telah dinilai dan hasilnya dicatat.
- Ada persetujuan pemilik dan peserta/organisasi yang relevan, data uji minim risiko, serta proses penarikan/penghapusan yang jelas.
- Tenaga kesehatan meninjau kamus, template, kasus uji, ambang penerimaan, dan contoh hasil.
- Penilaian membandingkan transkrip terhadap referensi buatan reviewer sebelum melihat hasil model; laporkan recall istilah, substitusi, penghapusan, dan false insertion per tipe audio.
- Setiap ringkasan/keputusan/tindak lanjut memiliki dukungan kutipan; tidak ada diagnosis atau rekomendasi terapi yang dihasilkan otomatis.
- Peninjau privasi/keamanan dan pihak berwenang organisasi menyetujui pemrosesan, provider, akses, retensi, penghapusan, dan respons insiden.
- Jika salah satu syarat tidak terpenuhi, tetap batasi penggunaan pada data sintetis/terde-identifikasi dan jangan menyatakan pilot domain siap.

## Backlog terkait

Urutan dan dependensi yang bisa diperiksa ada di [backlog](backlog.md), mulai dari B1.5. Scope aktif B1.5 ada di [plan discovery](plans/active-b1.5-discovery.md); plan gabungan B1.5–B1.12 ada di [04-healthcare-and-self-hosted-asr.md](plans/04-healthcare-and-self-hosted-asr.md), tetapi B1.6–B1.12 masih antre. [Penunjuk plan aktif](plans/README.md) menentukan pekerjaan yang boleh dimulai. Rapat tim kesehatan dan konsultasi pasien–dokter memiliki alur serta gerbang berbeda. Backlog ASR menargetkan migrasi audio ke model open-source self-hosted setelah seleksi, data, evaluasi, dan infrastruktur siap.
