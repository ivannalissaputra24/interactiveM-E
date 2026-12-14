import type { QuestionType } from "../../shared/questions";

export const TYPE_INFO: Record<QuestionType, { label: string; group: string; hint: string }> = {
  mcq: { label: "Pilihan ganda", group: "Pengetahuan", hint: "Satu jawaban benar dari beberapa pilihan" },
  multi: { label: "Pilihan majemuk", group: "Pengetahuan", hint: "Beberapa jawaban benar" },
  tf: { label: "Benar atau salah", group: "Pengetahuan", hint: "Pernyataan yang dinilai benar atau salah" },
  short: { label: "Jawaban singkat", group: "Pengetahuan", hint: "Peserta mengetik jawaban singkat" },
  fib: { label: "Isian rumpang", group: "Pengetahuan", hint: "Peserta melengkapi bagian kosong pada kalimat" },
  image: { label: "Pilihan gambar", group: "Pengetahuan", hint: "Pilihan ganda dengan gambar pada tiap opsi" },
  pin: { label: "Pin pada gambar", group: "Partisipatif", hint: "Peserta menandai satu titik pada gambar" },
  geo: { label: "Lokasi di peta", group: "Partisipatif", hint: "Peserta menandai satu lokasi pada peta (OpenStreetMap)" },
  qna: { label: "Tanya jawab", group: "Partisipatif", hint: "Peserta mengirim pertanyaan, hanya fasilitator yang melihat daftarnya" },
  match: { label: "Mencocokkan", group: "Pengetahuan", hint: "Peserta memasangkan item di kiri dengan kanan" },
  ranking: { label: "Pengurutan", group: "Pengetahuan", hint: "Peserta mengurutkan pilihan" },
  likert: { label: "Skala Likert", group: "Opini", hint: "Tingkat setuju atau tidak setuju" },
  rating: { label: "Skala penilaian", group: "Opini", hint: "Nilai 1 sampai 5 atau 1 sampai 10" },
  ynm: { label: "Ya, tidak, mungkin", group: "Opini", hint: "Tiga pilihan tetap" },
  open: { label: "Pertanyaan terbuka", group: "Opini", hint: "Jawaban teks bebas" },
  wordcloud: { label: "Awan kata", group: "Partisipatif", hint: "Kata atau frasa singkat dari semua peserta" },
};

export const LIKERT_DEFAULT = ["Sangat tidak setuju", "Tidak setuju", "Netral", "Setuju", "Sangat setuju"];
export const CATEGORIES = ["Pelatihan", "Monitoring dan evaluasi", "Konsultasi masyarakat", "Diskusi kelompok terarah", "Pertemuan pemangku kepentingan", "Survei dan umpan balik", "Lainnya"];
export const ROUND_KIND: Record<string, string> = { standalone: "Sesi biasa", pre: "Pre-test", post: "Post-test", followup: "Tindak lanjut" };
export const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draf", cls: "bg-paper text-muted" },
  lobby: { label: "Menunggu peserta", cls: "bg-kunyit-soft text-[#7a5300]" },
  live: { label: "Berlangsung", cls: "bg-daun-soft text-daun" },
  ended: { label: "Selesai", cls: "bg-batik-soft text-batik" },
};
export const pct = (v: number | null | undefined, d = 0) => (v == null ? "-" : `${(v * 100).toFixed(d)}%`);
export const num = (v: number | null | undefined, d = 1) => (v == null ? "-" : v.toFixed(d));
export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "-");
