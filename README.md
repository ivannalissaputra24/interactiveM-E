# Interaktif M&E

Platform keterlibatan interaktif berbahasa Indonesia untuk lokakarya, pelatihan, konsultasi masyarakat, dan monitoring program. Peserta menjawab dari ponsel tanpa akun; fasilitator melihat hasil langsung; semua jawaban tersimpan di database dan dapat diekspor ke CSV.

Berjalan sepenuhnya di paket gratis Cloudflare (Workers, Durable Objects, D1). Tidak ada layanan berbayar atau API pihak ketiga.

## Arsitektur singkat

- `src/web`: aplikasi React (Vite, Tailwind). Semua teks antarmuka dalam bahasa Indonesia.
- `src/worker`: Worker (Hono). REST API, autentikasi, dan satu Durable Object `SessionRoom` per sesi langsung.
- `src/shared`: logika bersama untuk 10 tipe pertanyaan (validasi, penilaian, ringkasan), pesan WebSocket, dan analitik. Dipakai server dan browser.
- `migrations`: skema D1.

Alur jawaban: ponsel, WebSocket, `SessionRoom` menyimpan jawaban di SQLite miliknya lebih dulu, baru mengirim konfirmasi ke peserta, lalu menyalin ke D1 secara berkelompok. Jika D1 menolak (batas harian) atau server mati, jawaban tidak hilang dan disalin ulang otomatis.

## Menjalankan secara lokal

```bash
npm install
npm run db:migrate:local
npm run build          # membuat dist/ untuk wrangler
npm run dev:worker     # http://localhost:8787 (API, WebSocket, dan aplikasi)
```
Untuk pengembangan antarmuka dengan hot reload, jalankan `npm run dev` di terminal lain (http://localhost:5173, meneruskan /api ke 8787).

Saat pertama dibuka, aplikasi meminta pembuatan akun administrator.

## Pengujian

```bash
npm run typecheck
npm test                         # uji unit logika bersama
node scripts/e2e.mjs http://localhost:8787 50     # simulasi 50 ponsel, server harus berjalan
python3 scripts/ui_smoke.py      # uji browser (Playwright + Chrome)
```
`scripts/recovery.mjs` menguji pemulihan setelah server dimatikan paksa (`a`, matikan dan nyalakan ulang server, lalu `b`).

## Deployment ke Cloudflare

1. Buat akun Cloudflare gratis dan repositori GitHub untuk proyek ini.
2. Buat database: `npx wrangler d1 create mne-platform`, lalu salin `database_id` ke `wrangler.jsonc`.
3. Buat API token Cloudflare (izin: Workers Scripts Edit, D1 Edit) dan simpan di GitHub sebagai secret `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID`.
4. Push ke `main`. Workflow `.github/workflows/deploy.yml` menjalankan tes, menerapkan migrasi, dan men-deploy.
5. Buka alamat `*.workers.dev` yang diberikan dan buat akun administrator.

Variabel lingkungan: tidak ada yang wajib. Binding `DB` dan `SESSION_ROOM` ada di `wrangler.jsonc`.

## Batas paket gratis (periksa ulang sebelum dipakai)

Per akun per hari: 100.000 permintaan Worker, 100.000 permintaan Durable Object (pesan WebSocket masuk dihitung 20 banding 1), 100.000 baris tulis D1, 5 juta baris baca D1. Kuota habis membuat operasi itu gagal sampai 00.00 UTC. Rincian di dokumen arsitektur.

Hal yang belum terverifikasi di lingkungan nyata: waktu CPU hash kata sandi terhadap batas 10 ms Worker gratis, jumlah koneksi WebSocket bersamaan per sesi, dan cara D1 menghitung baris tulis untuk indeks. Ukur setelah deploy pertama.

## Model data dan privasi

- Setiap aktivitas, sesi, peserta, pertanyaan, dan jawaban punya id unik yang sama di semua ekspor.
- Jawaban tidak pernah ditimpa. Pertanyaan dengan batas lebih dari satu jawaban menambah baris baru.
- Pertanyaan bertanda anonim menyimpan jawaban tanpa id peserta dan tanpa poin. Server hanya mencatat bahwa peserta sudah menjawab (agar layar ponselnya benar), tanpa isi jawaban, dan catatan itu tidak pernah disalin ke D1.
- Mode identitas "anonim" tidak meminta nama, tetapi peserta tetap memiliki penanda acak agar pre-test dan post-test bisa dipasangkan.
- Ekspor CSV tidak memuat nama peserta kecuali dicentang.
- Aktivitas diarsipkan, tidak dihapus. Pertanyaan yang sudah punya jawaban tidak bisa dihapus atau diubah tipenya.

## Status fitur

**Fase 1 (MVP), selesai dan diuji secara lokal:** autentikasi dan peran, aktivitas, putaran (pre/post), sesi langsung (kode, QR, URL), layar fasilitator, ponsel peserta, gamifikasi yang dapat dimatikan, demografi opsional, analitik, ekspor CSV, pengguna.

**Fase 2, selesai dan diuji secara lokal:**
- Tipe pertanyaan baru: isian rumpang (`___` pada kalimat, beberapa jawaban diterima per bagian) dan mencocokkan. Pilihan gambar (URL gambar per opsi), pin pada gambar (peta panas titik, jawaban anonim disarankan), dan tanya jawab (peserta mengirim pertanyaan, hanya fasilitator yang melihat daftarnya, tanpa pemungutan suara). Total 15 tipe.
- Ekspor Excel (satu berkas, satu lembar per jenis ekspor) dan laporan cetak (`/app/aktivitas/:id/laporan`, simpan sebagai PDF lewat dialog cetak peramban).
- Pengodean manual jawaban terbuka: buku kode per aktivitas, beberapa kode per jawaban, saring menurut kode, kolom `codes` pada ekspor jawaban mentah. Jawaban asli tidak diubah.
- Tim: nama tim di pengaturan aktivitas, peserta memilih tim saat bergabung, peringkat tim (rata-rata poin per anggota) di layar langsung, kolom tim pada ekspor, tabel per tim di hasil.
- Indikator M&E kustom (migrasi `0002`): persentase benar, rata-rata skala, persentase nilai tinggi, persentase memilih satu opsi, tingkat partisipasi; dengan target dan status tercapai.
- Perbandingan lintas aktivitas (`/app/perbandingan`): ringkasan, pertanyaan dengan teks yang sama, dan indikator dengan nama yang sama.

**Batasan yang perlu diketahui**
- Pada tipe mencocokkan, pasangan yang benar dapat disimpulkan dari data yang diterima ponsel peserta oleh orang yang memeriksa lalu lintas jaringan. Cukup untuk uji pemahaman berisiko rendah, tidak untuk ujian.
- Skor tim memakai rata-rata per anggota. Analisis pre/post bersifat deskriptif, tanpa uji signifikansi.
- Perbandingan dan laporan dihitung di peramban dari data mentah, sehingga aktivitas dengan puluhan ribu jawaban akan terasa lambat.
- Tim, pengodean, dan indikator diuji lewat skrip dan peramban lokal. Belum diuji di Cloudflare sungguhan.

**Fase 3, selesai dan diuji secara lokal:**
- API baca-saja (`/api/v1`) dengan kunci API (`/app/kunci-api`, migrasi `0003`). Kunci berawalan `mne_`, hanya hash sha256 yang disimpan, hanya metode GET, dan hanya data milik pemilik kunci.
- Tanya jawab dengan suara (migrasi `0004`): peserta memberi satu suara per pertanyaan. Suara hanya bisa ditambah, tidak bisa dibatalkan. Ponsel memperbarui daftar dengan polling tiap 4 detik.
- Survei mandiri (migrasi `0005`): peserta menjawab dengan kecepatan sendiri tanpa poin dan tanpa batas waktu. Fasilitator hanya bisa mengakhiri sesi.
- Bahasa: tombol ID/EN di layar peserta. Layar fasilitator tetap berbahasa Indonesia.
- Antrean luring: jawaban yang belum terkonfirmasi disimpan di `localStorage` ponsel dan dikirim ulang saat tersambung kembali. Server membuang duplikat berdasarkan `requestId`.
- Saran kode untuk jawaban terbuka (migrasi `0006`): pencocokan kata kunci yang Anda tulis sendiri, ditambah frasa dua kata yang sering muncul. Ini bukan AI.
- Pertanyaan lokasi di peta: Leaflet dengan OpenStreetMap (gratis, tanpa kunci API). Hasil tampil sebagai titik di peta dan dapat diunduh sebagai GeoJSON tanpa nama peserta.

**Batasan fase 3**
- Ubin peta OpenStreetMap dan gambar dari tautan luar tidak bisa diuji di lingkungan pengembangan ini karena jaringan keluar diblokir. Titik, ekspor, dan penyimpanan sudah diuji, tampilan peta dengan ubin asli belum. Peserta perlu koneksi internet untuk melihat peta. Kebijakan penggunaan ubin OSM membatasi pemakaian berat, jadi untuk acara besar pertimbangkan penyedia ubin sendiri.
- Saran kode berbasis kata kunci. Pengelompokan otomatis dengan AI sengaja tidak dibuat dan tidak diuji, karena layanan AI berbayar dilarang untuk proyek ini.
- Terjemahan hanya mencakup layar peserta.
- Tanya jawab belum bisa membatalkan suara, dan pembaruan memakai polling, bukan siaran langsung.
- Semua pengujian dilakukan di `wrangler dev` lokal. Belum ada yang diuji di Cloudflare sungguhan.

**Belum ada:** unggah gambar (gambar harus berupa tautan yang sudah ada, supaya tidak memakai penyimpanan berbayar); laporan yang dibuat otomatis oleh AI; seret dan lepas (pengurutan memakai tombol naik dan turun); analisis signifikansi statistik; deployment.


## Ruang fasilitasi (penambahan antarmuka)

Menu **Ruang fasilitasi** menambahkan dua kelompok alat yang sengaja dipisahkan:

- **Games & icebreaker:** kartu pemantik cerita, pengacak giliran peserta/kelompok, timer tantangan, dan panduan permainan fakta atau mitos. Bagian ini untuk mencairkan suasana dan meningkatkan energi, bukan untuk menghasilkan skor M&E formal.
- **Alat diskusi M&E:** cek suasana kelompok, kartu pertanyaan refleksi, pengurutan prioritas, serta lembar rencana tindak lanjut dengan isu, tindakan, penanggung jawab, tenggat, dan bukti/indikator. Draf dan catatan disimpan di browser perangkat fasilitator; ekspor CSV tersedia untuk arsip dan analisis lanjutan.

Untuk interaksi langsung dengan peserta melalui ponsel, gunakan sesi aktivitas yang sudah tersedia: tipe awan kata, skala Likert/penilaian, pengurutan, tanya jawab, pin pada gambar, dan lokasi peta. Untuk games kuis langsung, gunakan pilihan ganda, benar/salah, pilihan gambar, atau mencocokkan, lalu aktifkan gamifikasi bila diperlukan. Dengan demikian, penambahan ini tidak mengubah skema database, protokol sesi, maupun alur jawaban yang sudah ada.
