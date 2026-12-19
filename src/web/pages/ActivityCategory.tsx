import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { CATEGORIES } from "../lib/id";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Select, Textarea } from "../components/ui";

const config: Record<string, { type: string; title: string; description: string; purpose: string }> = {
  fasilitasi: { type: "facilitation", title: "Fasilitasi & pengumpulan data", description: "Ruang kerja untuk memandu diskusi, mengumpulkan masukan, dan merekam data peserta.", purpose: "Tidak ada kompetisi atau papan peringkat. Fasilitator dapat memandu pertanyaan secara langsung atau membagikan pengisian mandiri." },
  "pre-post": { type: "assessment", title: "Pre-test & post-test", description: "Ruang evaluasi untuk mengukur perubahan pengetahuan peserta sebelum dan sesudah kegiatan.", purpose: "Buat putaran Pre-test dan Post-test secara terpisah. Tautkan atau salin pertanyaan agar hasil dapat dibandingkan." },
  games: { type: "game", title: "Games & kompetisi", description: "Ruang permainan untuk kuis, tantangan, dan aktivitas kompetitif.", purpose: "Gunakan poin, bonus kecepatan, rentetan jawaban, dan papan peringkat untuk membangun pengalaman bermain." },
};

export default function ActivityCategory() {
  const { type = "" } = useParams(); const nav = useNavigate(); const cfg = config[type];
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState(""); const [open, setOpen] = useState(false); const [formErr, setFormErr] = useState("");
  const [f, setF] = useState({ title: "", description: "", category: CATEGORIES[0], target_group: "", identity_mode: "nickname" });
  const load = () => api("/api/activities").then((r) => setList(r.activities ?? [])).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const items = useMemo(() => (list ?? []).filter((a) => (a.activity_type ?? "facilitation") === cfg?.type), [list, cfg]);
  if (!cfg) return <div className="space-y-3"><h1 className="text-2xl font-extrabold">Jenis aktivitas tidak ditemukan</h1><Link to="/app/aktivitas" className="text-batik">Kembali ke Aktivitas</Link></div>;
  const [sampleBusy, setSampleBusy] = useState(false);
  const sampleQuestions = (kind: "facilitation" | "assessment" | "game") => {
    const base = (type: string, prompt: string, config: any = {}, correct: any = null, explanation: string | null = null) => ({
      type, prompt, config, correct, explanation, points: kind === "game" ? 100 : kind === "assessment" ? 1 : 0,
      time_limit_s: kind === "game" ? 20 : null, required: true, shuffle: false, anonymous: false, max_responses: 1,
    });
    if (kind === "facilitation") return [
      base("open", "Apa tantangan utama yang Anda hadapi dalam kegiatan atau pekerjaan saat ini?", { maxLength: 500 }),
      base("wordcloud", "Sebutkan satu kata yang paling menggambarkan kondisi kelompok atau wilayah Anda.", { maxLength: 80 }),
      base("likert", "Seberapa yakin Anda dapat menerapkan pengetahuan yang diperoleh?", { scaleMin: 1, scaleMax: 5, labels: ["Belum yakin", "Kurang yakin", "Cukup yakin", "Yakin", "Sangat yakin"] }),
      base("mcq", "Apakah kelompok Anda sudah memiliki rencana kerja bersama?", { options: ["Sudah dan berjalan", "Sudah, tetapi belum berjalan", "Sedang disusun", "Belum ada"] }, null),
    ];
    const assessment = [
      base("mcq", "Apa tujuan utama monitoring dan evaluasi (M&E)?", { options: ["Mengukur kemajuan dan mendukung perbaikan", "Menggantikan seluruh kegiatan", "Hanya memenuhi administrasi", "Menentukan siapa yang bersalah"] }, 0, "M&E membantu menilai kemajuan, hasil, dan kebutuhan perbaikan."),
      base("mcq", "Data yang baik untuk M&E seharusnya...", { options: ["Relevan, dapat diverifikasi, dan dikumpulkan secara konsisten", "Selalu berupa angka", "Dikumpulkan hanya pada akhir program", "Tidak perlu sumber"] }, 0),
      base("tf", "Indikator perlu memiliki definisi dan cara pengukuran yang jelas.", {}, true),
      base("mcq", "Apa langkah yang tepat ketika hasil pemantauan menunjukkan target belum tercapai?", { options: ["Menganalisis penyebab dan menyusun tindak lanjut", "Menghapus indikator", "Mengabaikan data", "Mengubah hasil tanpa verifikasi"] }, 0),
      base("open", "Sebutkan satu hal yang ingin Anda terapkan setelah pelatihan.", { maxLength: 300 }),
    ];
    const game = [
      base("mcq", "Apa kepanjangan dari GIS dalam konteks pemetaan?", { options: ["Geographic Information System", "Global Information Service", "General Imaging Software", "Geological Index Survey"] }, 0),
      base("tf", "Data koordinat dapat digunakan untuk menunjukkan lokasi suatu objek di permukaan bumi.", {}, true),
      base("mcq", "Manakah contoh data spasial?", { options: ["Batas wilayah dalam bentuk poligon", "Daftar hadir tanpa lokasi", "Catatan rapat", "Anggaran kegiatan"] }, 0),
      base("mcq", "Apa fungsi utama legenda pada peta?", { options: ["Menjelaskan simbol pada peta", "Menentukan ukuran kertas", "Menghitung jumlah peserta", "Mengubah sistem koordinat"] }, 0),
      base("mcq", "Mengapa validasi lapangan penting dalam pemetaan?", { options: ["Memeriksa kesesuaian data dengan kondisi nyata", "Mengganti semua data digital", "Menghilangkan metadata", "Memperbesar ukuran file"] }, 0),
    ];
    return kind === "assessment" ? assessment : game;
  };
  const createSample = async () => {
    setSampleBusy(true); setErr("");
    try {
      const kind = cfg.type as "facilitation" | "assessment" | "game";
      const title = kind === "facilitation" ? "CONTOH - Fasilitasi & Pengumpulan Data" : kind === "assessment" ? "CONTOH - Pre-test & Post-test" : "CONTOH - Games Pengetahuan GIS";
      const created = await api("/api/activities", { body: { title, description: "Aktivitas contoh untuk mencoba fitur platform. Silakan ubah atau hapus setelah pengujian.", category: "Contoh / Uji coba", target_group: "Peserta uji coba", identity_mode: "nickname", activity_type: kind } });
      const detail = await api(`/api/activities/${created.id}`);
      const first = detail.rounds[0];
      const roundKind = kind === "assessment" ? "pre" : "standalone";
      const roundTitle = kind === "assessment" ? "Pre-test" : kind === "game" ? "Babak 1 - Kuis GIS" : "Diskusi & pengumpulan data";
      await api(`/api/rounds/${first.id}`, { method: "PATCH", body: { kind: roundKind, title: roundTitle } });
      await api(`/api/rounds/${first.id}/questions`, { method: "PUT", body: { questions: sampleQuestions(kind) } });
      if (kind === "assessment") {
        await api(`/api/activities/${created.id}/rounds`, { body: { kind: "post", title: "Post-test", copyFromRoundId: first.id } });
      }
      nav(`/app/aktivitas/${created.id}`);
    } catch (e: any) { setErr(e.message || "Contoh aktivitas gagal dibuat."); }
    finally { setSampleBusy(false); }
  };
  const create = async (e: React.FormEvent) => { e.preventDefault(); setFormErr(""); try { const r = await api("/api/activities", { body: { ...f, activity_type: cfg.type } }); nav(`/app/aktivitas/${r.id}`); } catch (x: any) { setFormErr(x.message); } };
  const duplicate = async (id: string) => { try { await api(`/api/activities/${id}/duplicate`, { method: "POST", body: {} }); load(); } catch (e: any) { setErr(e.message); } };
  const archive = async (id: string) => { if (confirm("Arsipkan aktivitas ini? Data yang sudah terkumpul tidak dihapus.")) { try { await api(`/api/activities/${id}`, { method: "DELETE" }); load(); } catch (e: any) { setErr(e.message); } } };
  return <div className="space-y-5">
    <div><Link to="/app/aktivitas" className="text-sm font-bold text-batik">← Semua jenis aktivitas</Link><div className="mt-3 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-widest text-batik">Ruang aktivitas khusus</p><h1 className="mt-1 text-2xl font-extrabold">{cfg.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{cfg.description}</p></div><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={createSample} disabled={sampleBusy}>{sampleBusy ? "Menyiapkan contoh..." : "✨ Buat contoh siap uji"}</Button><Button onClick={() => setOpen(true)}>+ Buat aktivitas</Button></div></div></div>
    <Card className="border-l-4 border-l-batik"><p className="text-sm font-bold">Cara kerja</p><p className="mt-1 text-sm leading-6 text-muted">{cfg.purpose}</p></Card>
    <div className="flex items-center justify-between"><h2 className="font-extrabold">Daftar aktivitas</h2><span className="text-xs font-bold text-muted">{items.length} aktivitas</span></div>
    <ErrorNote>{err}</ErrorNote>
    {!list ? <Loading /> : items.length === 0 ? <Empty title="Belum ada aktivitas di kategori ini">Buat aktivitas pertama. Aktivitas yang dibuat dari halaman ini otomatis masuk ke kategori {cfg.title}.</Empty> : <ul className="grid gap-3 md:grid-cols-2">{items.map((a) => <li key={a.id}><Card className="flex h-full flex-col"><Link to={`/app/aktivitas/${a.id}`} className="text-lg font-extrabold hover:text-batik">{a.title}</Link><p className="mt-1 text-sm text-muted">{a.category ?? "Tanpa kategori"}{a.target_group ? ` · ${a.target_group}` : ""}</p><p className="mt-3 text-sm">{a.question_count} pertanyaan · {a.session_count} sesi · {a.participant_count} peserta · {a.response_count} jawaban</p><div className="mt-4 flex flex-wrap gap-2"><Button size="sm" onClick={() => nav(`/app/aktivitas/${a.id}`)}>Buka</Button><Button size="sm" variant="secondary" onClick={() => nav(`/app/aktivitas/${a.id}/hasil`)}>Hasil</Button><Button size="sm" variant="ghost" onClick={() => duplicate(a.id)}>Duplikat</Button><Button size="sm" variant="ghost" onClick={() => archive(a.id)}>Arsipkan</Button></div></Card></li>)}</ul>}
    {open && <Modal title={`Buat aktivitas: ${cfg.title}`} onClose={() => setOpen(false)}><form onSubmit={create} className="space-y-4"><Field label="Judul aktivitas"><Input required autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Masukkan judul aktivitas" /></Field><Field label="Kategori"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field><Field label="Kelompok sasaran"><Input value={f.target_group} onChange={(e) => setF({ ...f, target_group: e.target.value })} placeholder="Contoh: Peserta pelatihan" /></Field><Field label="Deskripsi"><Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label="Identitas peserta"><Select value={f.identity_mode} onChange={(e) => setF({ ...f, identity_mode: e.target.value })}><option value="anonymous">Anonim</option><option value="nickname">Nama panggilan</option><option value="named">Nama lengkap</option></Select></Field><ErrorNote>{formErr}</ErrorNote><Button className="w-full">Buat aktivitas</Button></form></Modal>}
  </div>;
}
