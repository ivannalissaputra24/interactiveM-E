import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { CATEGORIES } from "../lib/id";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Select, Textarea } from "../components/ui";

export default function Activities() {
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState("");
  const [sp, setSp] = useSearchParams(); const nav = useNavigate();
  const load = () => api("/api/activities").then((r) => setList(r.activities)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const [f, setF] = useState({ title: "", description: "", category: CATEGORIES[0], target_group: "", identity_mode: "nickname", activity_type: "facilitation" });
  const [formErr, setFormErr] = useState("");
  const activityTypeLabels: Record<string, string> = { facilitation: "Fasilitasi & pengumpulan data", assessment: "Pre-test & post-test", game: "Games & kompetisi" };
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setFormErr("");
    try { const r = await api("/api/activities", { body: f }); nav(`/app/aktivitas/${r.id}`); } catch (x: any) { setFormErr(x.message); }
  };
  const duplicate = async (id: string) => { await api(`/api/activities/${id}/duplicate`, { method: "POST", body: {} }); load(); };
  const archive = async (id: string) => { if (confirm("Arsipkan aktivitas ini? Data yang sudah terkumpul tidak dihapus.")) { await api(`/api/activities/${id}`, { method: "DELETE" }); load(); } };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold">Aktivitas</h1><Button onClick={() => setSp({ baru: "1" })}>Buat aktivitas</Button></div>
      <ErrorNote>{err}</ErrorNote>
      {!list ? <Loading /> : list.length === 0 ? <Empty title="Belum ada aktivitas">Mulai dengan satu aktivitas, misalnya pelatihan atau diskusi kelompok. Anda bisa menambahkan banyak pertanyaan di dalamnya.</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((a) => (
            <li key={a.id}>
              <Card className="flex h-full flex-col">
                <Link to={`/app/aktivitas/${a.id}`} className="text-lg font-bold hover:text-batik">{a.title}</Link>
                <p className="text-sm text-muted">{a.category ?? "Tanpa kategori"} · {activityTypeLabels[String(a.activity_type ?? "facilitation")] ?? activityTypeLabels.facilitation}</p>
                <p className="mt-3 text-sm">{a.question_count} pertanyaan, {a.session_count} sesi, {a.participant_count} peserta, {a.response_count} jawaban</p>
                <div className="mt-4 flex gap-2 pt-1">
                  <Button size="sm" onClick={() => nav(`/app/aktivitas/${a.id}`)}>Buka</Button>
                  <Button size="sm" variant="secondary" onClick={() => nav(`/app/aktivitas/${a.id}/hasil`)}>Hasil</Button>
                  <Button size="sm" variant="ghost" onClick={() => duplicate(a.id)}>Duplikat</Button>
                  <Button size="sm" variant="ghost" onClick={() => archive(a.id)}>Arsipkan</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {sp.get("baru") && (
        <Modal title="Aktivitas baru" onClose={() => setSp({})}>
          <form onSubmit={create} className="space-y-4">
            <Field label="Judul"><Input required autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Contoh: Pelatihan monitoring partisipatif" /></Field>
            <Field label="Jenis aktivitas" hint="Jenis ini menentukan alur sesi dan fitur yang ditampilkan."><Select value={f.activity_type} onChange={(e) => setF({ ...f, activity_type: e.target.value })}><option value="facilitation">Fasilitasi & pengumpulan data</option><option value="assessment">Pre-test & post-test</option><option value="game">Games & kompetisi</option></Select></Field>
            <Field label="Kategori"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Kelompok sasaran"><Input value={f.target_group} onChange={(e) => setF({ ...f, target_group: e.target.value })} placeholder="Contoh: Kader desa" /></Field>
            <Field label="Deskripsi"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Identitas peserta" hint="Bisa diubah nanti. Hanya kumpulkan data pribadi yang benar-benar diperlukan.">
              <Select value={f.identity_mode} onChange={(e) => setF({ ...f, identity_mode: e.target.value })}>
                <option value="anonymous">Anonim (tanpa nama)</option><option value="nickname">Nama panggilan</option><option value="named">Nama lengkap</option>
              </Select>
            </Field>
            <ErrorNote>{formErr}</ErrorNote>
            <Button className="w-full">Buat dan lanjut</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
