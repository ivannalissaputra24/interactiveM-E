import { useSyncExternalStore } from "react";

/**
 * Participant-facing language. The Indonesian text is the key, so a missing translation falls back to Indonesian
 * and nothing breaks. Facilitator screens stay in Indonesian; question text is whatever language the facilitator wrote.
 */
export type Lang = "id" | "en";
const KEY = "lang";
let lang: Lang = (() => { try { return localStorage.getItem(KEY) === "en" ? "en" : "id"; } catch { return "id"; } })();
const subs = new Set<() => void>();

export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  document.documentElement.lang = l;
  subs.forEach((f) => f());
}
export function useLang(): Lang {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang);
}

export const EN: Record<string, string> = {
  "Gabung ke sesi": "Join a session",
  "Masukkan kode yang tampil di layar fasilitator.": "Enter the code shown on the facilitator's screen.",
  "Kode sesi": "Session code",
  "Lanjut": "Continue",
  "Coba kode lain": "Try another code",
  "Memuat…": "Loading…",
  "Sesi ini sudah berakhir.": "This session has ended.",
  "Nama panggilan": "Nickname",
  "Nama ini tampil di layar fasilitator.": "This name appears on the facilitator's screen.",
  "Nama lengkap": "Full name",
  "Sesi ini anonim. Anda tidak perlu memasukkan nama.": "This session is anonymous. You don't need to enter a name.",
  "Tim *": "Team *",
  "Pilih tim": "Choose a team",
  "Kolom tanpa tanda bintang boleh dikosongkan.": "Fields without an asterisk can be left blank.",
  "Lewati": "Skip",
  "Bergabung": "Join",
  "Tidak dapat masuk ke sesi. Mungkin sesi sudah berakhir atau data Anda perlu diperbarui.": "Can't enter the session. It may have ended, or your details need refreshing.",
  "Gabung ulang": "Join again",
  "Menyambung…": "Connecting…",
  "Jawaban gagal dikirim.": "Your answer could not be sent.",
  "Terhubung": "Connected",
  "Menyambung ulang…": "Reconnecting…",
  "Terima kasih!": "Thank you!",
  "Sesi telah selesai dan jawaban Anda sudah tersimpan.": "The session is over and your answers are saved.",
  "Anda sudah masuk": "You're in",
  "Tunggu fasilitator memulai sesi. Layar ini akan berganti otomatis.": "Wait for the facilitator to start. This screen changes automatically.",
  "Bersiap": "Get ready",
  "Pertanyaan berikutnya akan segera muncul.": "The next question is coming up.",
  "Jawaban terkirim": "Answer sent",
  "Menunggu pertanyaan berikutnya.": "Waiting for the next question.",
  "Menunggu pertanyaan berikutnya…": "Waiting for the next question…",
  "Pertanyaan dari peserta": "Questions from participants",
  "Koneksi terputus. Jawaban akan dikirim otomatis saat tersambung kembali.": "Connection lost. Your answer will be sent automatically when you're back online.",
  "Benar": "Correct",
  "Belum tepat": "Not quite",
  "Anda tidak menjawab pertanyaan ini.": "You didn't answer this question.",
  "Hampir selesai": "Almost done",
  "Masih ada pertanyaan wajib yang belum dijawab.": "Some required questions are still unanswered.",
  "Lanjutkan menjawab": "Keep answering",
  "Lihat pertanyaan dari awal": "Review from the start",
  "Kemajuan survei": "Survey progress",
  "Sudah dijawab": "Already answered",
  "Sebelumnya": "Previous",
  "Berikutnya": "Next",
  "Papan peringkat": "Leaderboard",
  "Peringkat tim": "Team ranking",
  "Rata-rata poin per anggota.": "Average points per member.",
  "Kirim jawaban": "Send answer",
  "Pilihan gambar": "Image choices",
  "Pilihan jawaban": "Answer choices",
  "Pilih semua yang sesuai.": "Select all that apply.",
  "Urutkan dari yang paling penting (teratas). Gunakan tombol panah.": "Order from most important (top). Use the arrow buttons.",
  "Naik": "Up",
  "Turun": "Down",
  "Terendah": "Lowest",
  "Tertinggi": "Highest",
  "Tulis pertanyaan Anda": "Write your question",
  "Tulis jawaban Anda": "Write your answer",
  "Jawaban": "Answer",
  "Satu kata atau frasa singkat": "One word or a short phrase",
  "Ketik jawaban": "Type your answer",
  "Isi bagian yang kosong.": "Fill in the blanks.",
  "Pilih pasangan untuk setiap item. Tiap pasangan hanya dipakai sekali.": "Pick a match for each item. Each match can be used once.",
  "Pilih pasangan": "Choose a match",
  "Ketuk gambar untuk menandai satu titik. Ketuk lagi untuk memindahkannya.": "Tap the image to place one marker. Tap again to move it.",
  "Gambar untuk ditandai": "Image to mark",
  "Ketuk peta untuk menandai lokasi. Ketuk lagi untuk memindahkannya.": "Tap the map to mark a location. Tap again to move it.",
  "Memuat peta…": "Loading map…",
  "Belum ada pertanyaan yang masuk.": "No questions yet.",
  "Dukungan": "Votes",
  "Ya": "Yes",
  "Tidak": "No",
  "Mungkin": "Maybe",
  "Pertanyaan sudah ditutup.": "This question is closed.",
  "Waktu habis.": "Time is up.",
  "Survei sudah ditutup.": "The survey is closed.",
  "Batas jawaban untuk pertanyaan ini sudah tercapai.": "You've reached the answer limit for this question.",
  "Pilihan tidak valid.": "Invalid choice.",
  "Jawaban tidak boleh kosong.": "The answer can't be empty.",
  "Jawaban terlalu panjang.": "The answer is too long.",
  "Nilai di luar skala.": "Value is outside the scale.",
  "Urutan tidak valid.": "Invalid order.",
  "Isi semua bagian yang kosong.": "Fill in every blank.",
  "Pasangkan semua item.": "Match every item.",
  "Titik tidak valid.": "Invalid point.",
  "Jawaban tidak valid.": "Invalid answer.",
  "Peringkat Anda:": "Your rank:",
  "Peringkat akhir Anda:": "Your final rank:",
  "Pertanyaan {n} dari {total}": "Question {n} of {total}",
  "{n} terjawab": "{n} answered",
  "Sisa waktu {n} detik": "{n} seconds left",
  "{n} detik": "{n} s",
  "{n} jawaban menunggu dikirim": "{n} answer(s) waiting to be sent",
  "Anda menjawab {n} dari {total} pertanyaan. Jawaban Anda sudah tersimpan.": "You answered {n} of {total} questions. Your answers are saved.",
  "{n} poin": "{n} pts",
  "Tambah jawaban lain": "Add another answer",
  "Sudah didukung, {n} dukungan": "Already voted, {n} votes",
  "Dukung pertanyaan ini, {n} dukungan": "Upvote this question, {n} votes",
  "Tambah jawaban lain ({n} lagi)": "Add another answer ({n} more)",
  "Pilih": "Choose",
  "Bergabung…": "Joining…",
  "Kode sesi tidak ditemukan.": "Session code not found.",
  "Nama ini sudah dipakai peserta lain di sesi ini. Gunakan nama lain.": "Another participant already uses this name in this session. Pick a different one.",
  "Pilih tim Anda.": "Choose your team.",
  "Data tidak valid.": "Invalid details.",
  "Sesi tidak ditemukan.": "Session not found.",
  "Perlu masuk terlebih dahulu.": "Please sign in first.",
  "Terjadi kesalahan pada server.": "Something went wrong on the server.",
  "+{n} poin": "+{n} pts",
  "{n} benar berturut-turut": "{n} correct in a row",
  "Peringkat akhir Anda: {n}": "Your final rank: {n}",
  "Peringkat Anda: {n}": "Your rank: {n}",
};

/** Translate a (Indonesian) UI string; `{name}` placeholders are filled from vars. */
export function t(id: string, vars?: Record<string, string | number>): string {
  let out = lang === "en" ? EN[id] ?? id : id;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}
