import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { CATEGORIES, fmtDate, ROUND_KIND, STATUS, TYPE_INFO } from "../lib/id";
import { QUESTION_TYPES, type QuestionType } from "../../shared/questions";
import { DEFAULT_GAMIFICATION, parseSettings } from "../../shared/messages";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Select, Textarea, Toggle } from "../components/ui";
import { blankQuestion, QuestionEditor, type Draft } from "../questions/Editor";

type Tab = "pertanyaan" | "sesi" | "peserta" | "pengaturan";

export default function ActivityPage() {
  const { id } = useParams(); const nav = useNavigate();
  const [data, setData] = useState<any>(null); const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("pertanyaan");
  const load = useCallback(() => api(`/api/activities/${id}`).then(setData).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  if (err) return <ErrorNote>{err}</ErrorNote>;
  if (!data) return <Loading />;
  const a = data.activity;
  const tabs: [Tab, string][] = [["pertanyaan", "Pertanyaan"], ["sesi", "Sesi"], ["peserta", "Data peserta"], ["pengaturan", "Pengaturan"]];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link to="/app/aktivitas" className="text-sm font-semibold text-batik">Semua aktivitas</Link><h1 className="text-2xl font-extrabold">{a.title}</h1><p className="text-sm text-muted">{a.category ?? "Tanpa kategori"}{a.target_group ? `, untuk ${a.target_group}` : ""}</p></div>
        <Button variant="secondary" onClick={() => nav(`/app/aktivitas/${id}/hasil`)}>Lihat hasil dan ekspor</Button>
      </div>
      <div role="tablist" className="flex gap-1 border-b border-line">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-bold ${tab === k ? "border-batik text-batik" : "border-transparent text-muted hover:text-ink"}`}>{l}</button>)}
      </div>
      {tab === "pertanyaan" && <Builder data={data} reload={load} />}
      {tab === "sesi" && <Sessions data={data} />}
      {tab === "peserta" && <Demographics data={data} reload={load} />}
      {tab === "pengaturan" && <Settings data={data} reload={load} />}
    </div>
  );
}

// ---- Question builder ----------------------------------------------------------
function toDraft(q: any): Draft {
  return { id: q.id, type: q.type, prompt: q.prompt, config: q.config, correct: q.correct, points: q.points, time_limit_s: q.time_limit_s, required: q.required, shuffle: q.shuffle, anonymous: q.anonymous, max_responses: q.max_responses, explanation: q.explanation, media_url: q.media_url, source_question_id: q.source_question_id, locked: q.response_count > 0 };
}

function Builder({ data, reload }: { data: any; reload: () => Promise<any> }) {
  const [roundId, setRoundId] = useState<string>(data.rounds[0]?.id);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false); const [err, setErr] = useState(""); const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false); const [roundModal, setRoundModal] = useState(false);
  const round = data.rounds.find((r: any) => r.id === roundId) ?? data.rounds[0];

  useEffect(() => { setDrafts(data.questions.filter((q: any) => q.round_id === round?.id).map(toDraft)); setDirty(false); setErr(""); }, [round?.id, data]);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  const update = (i: number, q: Draft) => { setDrafts(drafts.map((d, j) => (j === i ? q : d))); setDirty(true); setSaved(false); };
  const move = (i: number, d: number) => { const n = [...drafts]; [n[i], n[i + d]] = [n[i + d], n[i]]; setDrafts(n); setDirty(true); };
  const save = async () => {
    setErr("");
    try {
      const payload = drafts.map(({ locked, source_question_id, ...q }) => ({ ...q, media_url: q.media_url || undefined, correct: q.correct ?? null }));
      await api(`/api/rounds/${round.id}/questions`, { method: "PUT", body: { questions: payload } });
      await reload(); setSaved(true);
    } catch (e: any) { setErr(e.message); }
  };
  const delRound = async () => {
    if (!confirm(`Hapus putaran "${round.title}" beserta pertanyaannya?`)) return;
    try { await api(`/api/rounds/${round.id}`, { method: "DELETE" }); setRoundId(data.rounds.find((r: any) => r.id !== round.id)?.id); await reload(); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {data.rounds.map((r: any) => <button key={r.id} onClick={() => setRoundId(r.id)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${r.id === round?.id ? "bg-batik text-white" : "bg-white text-muted border border-line"}`}>{r.title}<span className="ml-1.5 text-xs opacity-70">{ROUND_KIND[r.kind]}</span></button>)}
        <Button variant="secondary" size="sm" onClick={() => setRoundModal(true)}>Tambah putaran</Button>
        {data.rounds.length > 1 && <Button variant="ghost" size="sm" onClick={delRound}>Hapus putaran ini</Button>}
      </div>
      {round?.kind === "post" && <p className="rounded-xl bg-kunyit-soft px-4 py-2.5 text-sm">Pertanyaan yang disalin dari pre-test tetap tertaut, sehingga hasilnya bisa dibandingkan per pertanyaan dan per peserta.</p>}
      {drafts.length === 0 && <Empty title="Putaran ini belum punya pertanyaan">Tambahkan pertanyaan pertama. Campurkan tipe pengetahuan, opini, dan partisipatif sesuai kebutuhan sesi.</Empty>}
      <div className="space-y-4">{drafts.map((q, i) => <QuestionEditor key={q.id ?? i} q={q} index={i} count={drafts.length} onChange={(x) => update(i, x)} onMove={(d) => move(i, d)} onRemove={() => { setDrafts(drafts.filter((_, j) => j !== i)); setDirty(true); }} />)}</div>
      <ErrorNote>{err}</ErrorNote>
      <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button variant="secondary" onClick={() => setAdding(true)}>Tambah pertanyaan</Button>
        <Button onClick={save} disabled={!dirty}>Simpan pertanyaan</Button>
        <span className="text-sm text-muted" role="status">{dirty ? "Ada perubahan yang belum disimpan" : saved ? "Tersimpan" : `${drafts.length} pertanyaan`}</span>
      </div>
      {adding && (
        <Modal title="Pilih tipe pertanyaan" onClose={() => setAdding(false)} wide>
          {["Pengetahuan", "Opini", "Partisipatif"].map((g) => (
            <div key={g} className="mb-4"><p className="mb-2 text-sm font-bold text-muted">{g}</p>
              <div className="grid gap-2 sm:grid-cols-2">{QUESTION_TYPES.filter((t) => TYPE_INFO[t].group === g).map((t) => (
                <button key={t} onClick={() => { setDrafts([...drafts, blankQuestion(t as QuestionType)]); setDirty(true); setAdding(false); }} className="rounded-xl border border-line p-3 text-left hover:border-batik hover:bg-batik-soft"><span className="block font-bold">{TYPE_INFO[t].label}</span><span className="text-xs text-muted">{TYPE_INFO[t].hint}</span></button>))}</div>
            </div>))}
        </Modal>
      )}
      {roundModal && <RoundModal data={data} onClose={() => setRoundModal(false)} onDone={async (rid) => { setRoundModal(false); await reload(); setRoundId(rid); }} />}
    </div>
  );
}

function RoundModal({ data, onClose, onDone }: { data: any; onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({ kind: "post", title: "Post-test", copyFromRoundId: data.rounds[0]?.id ?? "" }); const [err, setErr] = useState("");
  const go = async (e: React.FormEvent) => { e.preventDefault(); try { const r = await api(`/api/activities/${data.activity.id}/rounds`, { body: { ...f, copyFromRoundId: f.copyFromRoundId || null } }); onDone(r.id); } catch (x: any) { setErr(x.message); } };
  return (
    <Modal title="Tambah putaran" onClose={onClose}>
      <form onSubmit={go} className="space-y-4">
        <Field label="Jenis"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, title: ROUND_KIND[e.target.value] })}>{Object.entries(ROUND_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Nama putaran"><Input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Salin pertanyaan dari" hint="Untuk post-test, salin dari pre-test agar hasilnya bisa dibandingkan."><Select value={f.copyFromRoundId} onChange={(e) => setF({ ...f, copyFromRoundId: e.target.value })}><option value="">Mulai kosong</option>{data.rounds.map((r: any) => <option key={r.id} value={r.id}>{r.title}</option>)}</Select></Field>
        <ErrorNote>{err}</ErrorNote><Button className="w-full">Tambah</Button>
      </form>
    </Modal>
  );
}

// ---- Sessions -----------------------------------------------------------------
function Sessions({ data }: { data: any }) {
  const nav = useNavigate(); const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState("");
  const [roundId, setRoundId] = useState(data.rounds[0].id);
  const load = () => api(`/api/sessions/activity/${data.activity.id}`).then((r) => setList(r.sessions));
  useEffect(() => { load(); }, []);
  const start = async (mode: "live" | "survey" = "live", experienceMode: "fgd" | "game" = "fgd") => { setErr(""); try { const r = await api(`/api/sessions/activity/${data.activity.id}`, { body: { roundId, mode, experienceMode } }); nav(`/app/sesi/${r.id}`); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="space-y-4">
      <Card className="border-l-4 border-l-batik"><p className="text-sm font-bold">{({facilitation:"Fasilitasi & pengumpulan data",assessment:"Evaluasi pelatihan: pre-test dan post-test",game:"Games & kompetisi"} as Record<string,string>)[data.activity.activity_type ?? "facilitation"]}</p><p className="mt-1 text-sm text-muted">{data.activity.activity_type === "assessment" ? "Jalankan pre-test dan post-test sebagai putaran terpisah. Gunakan pertanyaan yang tertaut agar hasil dapat dibandingkan." : data.activity.activity_type === "game" ? "Sesi ini menggunakan poin, bonus, dan leaderboard sesuai pengaturan gamifikasi." : "Pilih presentasi terpandu atau mode mandiri. Aktivitas ini tidak menggunakan leaderboard."}</p></Card>
      <Card className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><Field label="Putaran yang dijalankan"><Select value={roundId} onChange={(e) => setRoundId(e.target.value)}>{data.rounds.map((r: any) => <option key={r.id} value={r.id}>{r.title} ({ROUND_KIND[r.kind]})</option>)}</Select></Field></div>
        {data.activity.activity_type === "game" ? <Button size="lg" variant="kunyit" onClick={() => start("live", "game")}>Mulai permainan</Button> : data.activity.activity_type === "assessment" ? <><Button size="lg" onClick={() => start("live", "fgd")}>Mulai pre/post-test</Button><p className="basis-full text-xs text-muted">Pilih putaran Pre-test atau Post-test di atas sebelum memulai.</p></> : <><Button size="lg" onClick={() => start("live", "fgd")}>Mulai fasilitasi</Button><Button size="lg" variant="secondary" onClick={() => start("survey")}>Mode mandiri</Button></> }
        <div className="basis-full"><ErrorNote>{err}</ErrorNote></div>
      </Card>
      {!list ? <Loading /> : list.length === 0 ? <Empty title="Belum ada sesi">Mulai sesi untuk mendapatkan kode dan kode QR bagi peserta.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white"><table className="w-full text-sm">
          <thead className="bg-paper text-left text-muted"><tr><th className="p-3">Kode</th><th>Putaran</th><th>Status</th><th>Peserta</th><th>Jawaban</th><th>Dimulai</th><th /></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.id} className="border-t border-line"><td className="p-3 font-mono font-bold">{s.join_code}{s.mode === "survey" ? <span className="ml-2 rounded-full bg-batik-soft px-2 py-0.5 font-sans text-xs font-semibold text-batik">Survei</span> : <span className="ml-2 rounded-full bg-daun-soft px-2 py-0.5 font-sans text-xs font-semibold text-daun">{s.experience_mode === "game" ? "Games" : "FGD / M&E"}</span>}</td><td>{s.round_title}</td><td><Badge className={STATUS[s.status].cls}>{STATUS[s.status].label}</Badge></td><td>{s.participants}</td><td>{s.responses}</td><td>{fmtDate(s.started_at)}</td>
              <td className="p-3 text-right">{s.status !== "ended" ? <Button size="sm" onClick={() => nav(`/app/sesi/${s.id}`)}>Buka</Button> : <Button size="sm" variant="secondary" onClick={() => nav(`/app/aktivitas/${data.activity.id}/hasil?sesi=${s.id}`)}>Hasil</Button>}</td></tr>))}</tbody>
        </table></div>
      )}
    </div>
  );
}

// ---- Demographic fields -------------------------------------------------------
function Demographics({ data, reload }: { data: any; reload: () => Promise<any> }) {
  const [fields, setFields] = useState<any[]>(data.demographics); const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  const set = (i: number, p: any) => { setFields(fields.map((f, j) => (j === i ? { ...f, ...p } : f))); setOk(false); };
  const preset = (key: string, label: string, options: string[]) => setFields([...fields, { key, label, kind: "select", options, required: false }]);
  const save = async () => { setErr(""); try { await api(`/api/activities/${data.activity.id}/demographics`, { method: "PUT", body: { fields: fields.map((f) => ({ id: f.id, key: f.key, label: f.label, kind: f.kind, options: f.options ?? [], required: !!f.required })) } }); await reload(); setOk(true); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="space-y-4">
      <Card><p className="text-sm">Pertanyaan demografi muncul saat peserta bergabung. <strong>Semua bersifat opsional kecuali Anda menandainya wajib.</strong> Kumpulkan hanya data yang benar-benar dibutuhkan untuk analisis.</p></Card>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => preset("jenis_kelamin", "Jenis kelamin", ["Perempuan", "Laki-laki"])}>Tambah jenis kelamin</Button>
        <Button variant="secondary" size="sm" onClick={() => preset("kelompok_umur", "Kelompok umur", ["Di bawah 18", "18 sampai 24", "25 sampai 34", "35 sampai 49", "50 ke atas"])}>Tambah kelompok umur</Button>
        <Button variant="secondary" size="sm" onClick={() => setFields([...fields, { key: "desa", label: "Desa atau lokasi", kind: "text", options: [], required: false }])}>Tambah desa atau lokasi</Button>
        <Button variant="secondary" size="sm" onClick={() => preset("kategori_pemangku", "Kategori pemangku kepentingan", ["Pemerintah", "Masyarakat", "Organisasi masyarakat sipil", "Swasta"])}>Tambah kategori pemangku kepentingan</Button>
        <Button variant="ghost" size="sm" onClick={() => setFields([...fields, { key: `kolom_${fields.length + 1}`, label: "", kind: "text", options: [], required: false }])}>Kolom kustom</Button>
      </div>
      {fields.length === 0 && <Empty title="Tidak ada pertanyaan demografi">Peserta hanya akan diminta nama sesuai pengaturan identitas.</Empty>}
      {fields.map((f, i) => (
        <Card key={i} className="grid gap-3 md:grid-cols-[1fr_150px_1fr_auto] md:items-end">
          <Field label="Label"><Input value={f.label} onChange={(e) => set(i, { label: e.target.value })} /></Field>
          <Field label="Tipe"><Select value={f.kind} onChange={(e) => set(i, { kind: e.target.value })}><option value="select">Pilihan</option><option value="text">Teks</option><option value="number">Angka</option></Select></Field>
          {f.kind === "select" ? <Field label="Pilihan (satu per baris)"><Textarea rows={3} value={(f.options ?? []).join("\n")} onChange={(e) => set(i, { options: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field> : <div />}
          <div className="space-y-2"><Toggle checked={!!f.required} onChange={(v) => set(i, { required: v })} label="Wajib" /><Button variant="danger" size="sm" onClick={() => { setFields(fields.filter((_, j) => j !== i)); setOk(false); }}>Hapus</Button></div>
          <p className="text-xs text-muted md:col-span-4">Nama kolom di ekspor: <code>{f.key}</code></p>
        </Card>
      ))}
      <ErrorNote>{err}</ErrorNote>
      <div className="flex items-center gap-3"><Button onClick={save}>Simpan</Button>{ok && <span className="text-sm text-daun" role="status">Tersimpan</span>}</div>
    </div>
  );
}

// ---- Settings ----------------------------------------------------------------
function Settings({ data, reload }: { data: any; reload: () => Promise<any> }) {
  const a = data.activity;
  const [f, setF] = useState({ title: a.title, description: a.description ?? "", category: a.category ?? "", activity_type: a.activity_type ?? "facilitation", facilitator_name: a.facilitator_name ?? "", target_group: a.target_group ?? "", planned_at: a.planned_at ?? "", duration_min: a.duration_min ?? "", visibility: a.visibility, registration: a.registration, identity_mode: a.identity_mode, settings: parseSettings(JSON.stringify(a.settings)) });
  const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  const g = f.settings.gamification;
  const setG = (p: Partial<typeof g>) => { setF({ ...f, settings: { ...f.settings, gamification: { ...g, ...p } } }); setOk(false); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    try { await api(`/api/activities/${a.id}`, { method: "PATCH", body: { ...f, duration_min: f.duration_min ? Number(f.duration_min) : null, planned_at: f.planned_at || null } }); await reload(); setOk(true); } catch (x: any) { setErr(x.message); }
  };
  const S = (k: keyof typeof f) => (e: any) => { setF({ ...f, [k]: e.target.value }); setOk(false); };
  return (
    <form onSubmit={save} className="space-y-5">
      <Card className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><Field label="Judul"><Input required value={f.title} onChange={S("title")} /></Field></div>
        <div className="md:col-span-2"><Field label="Deskripsi"><Textarea rows={2} value={f.description} onChange={S("description")} /></Field></div>
        <Field label="Jenis aktivitas"><Select value={f.activity_type} onChange={S("activity_type")}><option value="facilitation">Fasilitasi & pengumpulan data</option><option value="assessment">Pre-test & post-test</option><option value="game">Games & kompetisi</option></Select></Field>
        <Field label="Kategori"><Select value={f.category} onChange={S("category")}><option value="">Tanpa kategori</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Nama fasilitator"><Input value={f.facilitator_name} onChange={S("facilitator_name")} /></Field>
        <Field label="Kelompok sasaran"><Input value={f.target_group} onChange={S("target_group")} /></Field>
        <Field label="Durasi sesi (menit)"><Input type="number" min={1} value={f.duration_min} onChange={S("duration_min")} /></Field>
        <Field label="Tanggal dan waktu"><Input type="datetime-local" value={f.planned_at} onChange={S("planned_at")} /></Field>
        <Field label="Akses sesi" hint="Sesi privat hanya dapat dibuka dengan kode."><Select value={f.visibility} onChange={S("visibility")}><option value="private">Privat</option><option value="public">Publik</option></Select></Field>
        <Field label="Identitas peserta" hint="Anonim: tidak ada nama. Peserta tetap punya penanda acak agar pre-test dan post-test bisa dipasangkan."><Select value={f.identity_mode} onChange={S("identity_mode")}><option value="anonymous">Anonim</option><option value="nickname">Nama panggilan</option><option value="named">Nama lengkap</option></Select></Field>
        <Field label="Registrasi peserta"><Select value={f.registration} onChange={S("registration")}><option value="none">Tanpa registrasi</option><option value="optional">Registrasi opsional</option><option value="required">Registrasi wajib</option></Select></Field>
      </Card>
      <Card className="space-y-3">
        <div><h2 className="font-bold">Tim</h2><p className="text-sm text-muted">Opsional. Jika diisi, peserta memilih tim saat bergabung. Skor tim adalah rata-rata poin anggota, dan tim tampil di ekspor data.</p></div>
        <Field label="Nama tim" hint="Satu nama per baris, maksimal 12 tim."><Textarea rows={3} value={(f.settings.teams ?? []).join("\n")} onChange={(e) => { setF({ ...f, settings: { ...f.settings, teams: e.target.value.split("\n").map((x: string) => x.trim()).filter(Boolean).slice(0, 12) } }); setOk(false); }} /></Field>
      </Card>
      <Card className="space-y-4">
        <div><h2 className="font-bold">Gamifikasi untuk sesi Games</h2><p className="text-sm text-muted">Pengaturan poin, bonus, dan peringkat hanya berlaku saat Anda memilih Games / Quiz. Sesi FGD / M&E tetap netral tanpa leaderboard dan tetap dapat menampilkan umpan balik benar atau belum tepat pada pertanyaan yang dinilai.</p></div>
        <Toggle checked={g.enabled} onChange={(v) => setG({ enabled: v })} label="Aktifkan gamifikasi" hint="Poin, peringkat, rentetan jawaban benar, dan animasi." />
        <div className={`grid gap-4 pl-14 sm:grid-cols-2 ${g.enabled ? "" : "pointer-events-none opacity-40"}`}>
          <Toggle checked={g.leaderboard} onChange={(v) => setG({ leaderboard: v })} label="Papan peringkat" />
          <Toggle checked={g.timeBonus} onChange={(v) => setG({ timeBonus: v })} label="Bonus kecepatan" hint="Hingga 50% poin tambahan untuk jawaban cepat." />
          <Toggle checked={g.streaks} onChange={(v) => setG({ streaks: v })} label="Bonus rentetan" hint="10% per jawaban benar berturut-turut, maksimal 50%." />
        </div>
        <Toggle checked={g.feedback} onChange={(v) => setG({ feedback: v })} label="Tampilkan benar atau salah kepada peserta" hint="Berlaku juga saat gamifikasi dimatikan, berguna untuk pelatihan." />
      </Card>
      <ErrorNote>{err}</ErrorNote>
      <div className="flex items-center gap-3"><Button size="lg">Simpan pengaturan</Button>{ok && <span className="text-sm text-daun" role="status">Tersimpan</span>}</div>
    </form>
  );
}
void DEFAULT_GAMIFICATION;
