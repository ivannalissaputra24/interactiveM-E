# Catatan penambahan — Platform Interaktif M&E

## Prinsip perubahan
- Mempertahankan arsitektur React/Vite, API Worker, Durable Object, skema D1, dan alur sesi yang sudah ada.
- Tidak mengubah tipe pertanyaan, format pesan WebSocket, maupun penyimpanan jawaban yang telah berjalan.
- Menambahkan halaman baru `/app/ruang-fasilitasi` dan tautan navigasi.

## Branding
- Kanvas krem `#F6F1E8`, midnight navy `#0F1722`, deep slate `#1F2A3A`, harvest brass `#B08D57`, warm sand `#E1C9A1`.
- Sidebar gelap, status aktif emas, kartu dengan garis tepi hangat, serta logo tunas SVG.
- Ikon navigasi dan ikon alat menggunakan SVG inline agar tidak menambah dependensi eksternal.

## Fitur baru
### Games & icebreaker
- Kartu pemantik cerita.
- Pengacak giliran peserta/kelompok.
- Timer tantangan dengan pilihan durasi.
- Panduan permainan fakta atau mitos.

### Alat diskusi M&E
- Pencatatan pulse check / suasana kelompok.
- Kartu pertanyaan refleksi.
- Pengurutan prioritas secara manual.
- Rencana tindak lanjut dengan isu, tindakan, penanggung jawab, tenggat, dan bukti/indikator.
- Catatan diskusi, penyimpanan draf di localStorage perangkat fasilitator, dan ekspor CSV.

## Batas penyimpanan
Draf pada halaman Ruang Fasilitasi disimpan lokal di browser perangkat fasilitator. Data tersebut tidak otomatis masuk ke database atau tersinkron ke perangkat peserta. Untuk respons peserta yang tersimpan terpusat, gunakan tipe pertanyaan/sesi langsung yang sudah ada: wordcloud, Likert/rating, ranking, Q&A, pin, dan geo. Kuis live dapat dibuat dari tipe pengetahuan dan gamifikasi yang sudah tersedia.

## Validasi
Pemeriksaan sintaks/struktur TypeScript dilakukan secara parsial. Build dan rangkaian tes proyek belum dapat dijalankan karena instalasi dependensi npm pada lingkungan kerja berulang kali timeout; tidak ada perubahan dependensi proyek.
