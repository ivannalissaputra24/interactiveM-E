import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { buildGeoJson, buildWorkbook, csvOf, download, EXPORTS } from "../lib/exports";
import { num, pct, ROUND_KIND, TYPE_INFO } from "../lib/id";
import { answerText, applyFilter, suggestCodes, topPhrases, evalIndicator, METRIC_FOR, type Indicator, type IndicatorMetric, byGroup, participantScores, participation, prePost, questionStats, scaleChange, type Dataset, type Filter, type Resp } from "../../shared/analytics";
import { isScorable } from "../../shared/questions";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading, Select } from "../components/ui";
import { ResultView, WordCloud } from "../questions/ResultView";

type Tab = "ringkasan" | "indikator" | "pertanyaan" | "pengetahuan" | "prepost" | "partisipasi" | "terbuka" | "ekspor";
const TABS: [Tab, string][] = [["ringkasan", "Ringkasan"], ["indikator", "Indikator"], ["pertanyaan", "Per pertanyaan"], ["pengetahuan", "Pengetahuan"], ["prepost", "Pre dan post"], ["partisipasi", "Partisipasi"], ["terbuka", "Jawaban terbuka"], ["ekspor", "Ekspor data"]];

export async function loadAll(id: string) {
  const ds: Dataset = await api(`/api/activities/${id}/dataset`);
  const rs: Resp[] = []; let after = "";
  for (;;) { const r = await api(`/api/activities/${id}/responses?limit=5000&after=${after}`); rs.push(...r.responses); if (!r.next) break; after = r.next; }
  return { ds, rs };
}

export default function Results() {
  const { id } = useParams(); const [sp] = useSearchParams();
  const [d, setD] = useState<{ ds: Dataset; rs: Resp[] } | null>(null); const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [filter, setFilter] = useState<Filter>({ sessionId: sp.get("sesi") ?? undefined });
  const [names, setNames] = useState(false);
  const refresh = () => loadAll(id!).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { refresh(); }, [id]);

  const f = useMemo(() => (d ? applyFilter(d.ds, d.rs, filter) : null), [d, filter]);
  if (err) return <ErrorNote>{err}</ErrorNote>;
  if (!d || !f) return <Loading />;
  const { ds } = d;
  const nameOf = (pid: string) => { const p = ds.participants.find((x) => x.id === pid); return p?.full_name ?? p?.nickname ?? pid.slice(-6); };
  const sessionLabel = (s: Dataset["sessions"][number]) => `${s.join_code}, ${ds.rounds.find((r) => r.id === s.round_id)?.title ?? ""}`;
  const field = ds.demographics.find((x) => x.id === filter.fieldId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link to={`/app/aktivitas/${id}`} className="text-sm font-semibold text-batik">Kembali ke aktivitas</Link><h1 className="text-2xl font-extrabold">Hasil: {ds.activity.title}</h1></div>
        <div className="flex gap-2"><Link to={`/app/aktivitas/${id}/laporan${filter.sessionId ? `?sesi=${filter.sessionId}` : ""}`}><Button variant="secondary" size="sm">Buka laporan cetak</Button></Link><Button variant="secondary" size="sm" onClick={refresh}>Muat ulang data</Button></div>
      </div>
      <Card className="grid gap-3 md:grid-cols-4">
        <Field label="Sesi"><Select value={filter.sessionId ?? ""} onChange={(e) => setFilter({ ...filter, sessionId: e.target.value || undefined })}><option value="">Semua sesi</option>{ds.sessions.map((s) => <option key={s.id} value={s.id}>{sessionLabel(s)}</option>)}</Select></Field>
        <Field label="Putaran"><Select value={filter.roundId ?? ""} onChange={(e) => setFilter({ ...filter, roundId: e.target.value || undefined })}><option value="">Semua putaran</option>{ds.rounds.map((r) => <option key={r.id} value={r.id}>{r.title} ({ROUND_KIND[r.kind]})</option>)}</Select></Field>
        <Field label="Kelompok demografi"><Select value={filter.fieldId ?? ""} onChange={(e) => setFilter({ ...filter, fieldId: e.target.value || undefined, value: undefined })}><option value="">Semua peserta</option>{ds.demographics.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field>
        <Field label="Nilai">{field?.kind === "select" ? <Select value={filter.value ?? ""} onChange={(e) => setFilter({ ...filter, value: e.target.value || undefined })}><option value="">Semua</option>{field.options.map((o) => <option key={o}>{o}</option>)}</Select> : <Input disabled={!field} value={filter.value ?? ""} onChange={(e) => setFilter({ ...filter, value: e.target.value || undefined })} placeholder={field ? "Cocok persis" : "Pilih kelompok dahulu"} />}</Field>
      </Card>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-bold ${tab === k ? "border-batik text-batik" : "border-transparent text-muted hover:text-ink"}`}>{l}</button>)}</div>

      {f.responses.length === 0 && tab !== "ekspor" ? <Empty title="Belum ada jawaban untuk filter ini">Ubah filter di atas, atau jalankan sesi dan kumpulkan jawaban peserta. Jawaban dari sesi yang sedang berlangsung muncul beberapa detik setelah dikirim.</Empty> : (
        <>
          {tab === "ringkasan" && <Summary ds={ds} f={f} />}
          {tab === "indikator" && <Indicators ds={ds} f={f} onSync={(indicators) => setD((x) => (x ? { ...x, ds: { ...x.ds, indicators } } : x))} />}
          {tab === "pertanyaan" && <PerQuestion ds={ds} f={f} />}
          {tab === "pengetahuan" && <Knowledge ds={ds} f={f} nameOf={nameOf} />}
          {tab === "prepost" && <PrePost ds={ds} rs={d.rs} filter={filter} />}
          {tab === "partisipasi" && <Participation ds={ds} f={f} />}
          {tab === "terbuka" && <Open ds={ds} f={f} onSync={(codebook, codes) => setD((x) => (x ? { ...x, ds: { ...x.ds, codebook, codes } } : x))} />}
        </>
      )}
      {tab === "ekspor" && (
        <div className="space-y-3">
          <Card><label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#27379b]" checked={names} onChange={(e) => setNames(e.target.checked)} /><span><strong>Sertakan nama peserta</strong><br /><span className="text-muted">Bawaan: nonaktif. Berkas hanya memuat id peserta acak. Id yang sama dipakai di semua berkas sehingga data tetap bisa digabungkan.</span></span></label><p className="mt-3 text-sm text-muted">Ekspor mengikuti filter di atas. Berkas berformat CSV UTF-8 dan dapat dibuka di Excel, R, Python, dan perangkat lunak SIG. Ekspor Excel (XLSX) menyusul di fase berikutnya.</p></Card>
          <Card className="flex flex-wrap items-center justify-between gap-3 border-batik/40 bg-batik-soft"><div><p className="font-bold">Semua data dalam satu berkas Excel</p><p className="text-sm text-muted">Satu lembar untuk tiap jenis ekspor di bawah, mengikuti filter dan pilihan nama di atas.</p></div><Button onClick={async () => { download(`${ds.activity.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "aktivitas"}.xlsx`, await buildWorkbook({ ds, rs: d.rs, filter, includeNames: names })); }}>Unduh Excel</Button></Card>
          {(() => { const g = buildGeoJson({ ds, rs: d.rs, filter, includeNames: names }); return g ? <Card className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold">Lokasi di peta (GeoJSON)</p><p className="text-sm text-muted">Satu titik per lokasi yang dikirim peserta, tanpa nama. Dapat dibuka di QGIS dan geojson.io.</p></div><Button onClick={() => download(g[0], new Blob([g[1]], { type: "application/geo+json" }))}>Unduh GeoJSON</Button></Card> : null; })()}
          {EXPORTS.map((x) => <Card key={x.id} className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold">{x.label}</p><p className="text-sm text-muted">{x.hint}</p></div><Button onClick={() => { const [n, t] = csvOf({ ds, rs: d.rs, filter, includeNames: names }, x.id); download(n, t); }}>Unduh CSV</Button></Card>)}
        </div>
      )}
    </div>
  );
}

type F = ReturnType<typeof applyFilter>;
const Stat = ({ label, value, sub }: { label: string; value: string | number; sub?: string }) => <Card><p className="text-sm font-semibold text-muted">{label}</p><p className="mt-1 text-3xl font-extrabold text-batik">{value}</p>{sub && <p className="mt-1 text-xs text-muted">{sub}</p>}</Card>;

function Summary({ ds, f }: { ds: Dataset; f: F }) {
  const p = participation(ds, f.responses, f);
  const sc = participantScores(ds, f.responses);
  const mean = sc.length ? sc.reduce((s, x) => s + (x.pct ?? 0), 0) / sc.length : null;
  const qs = questionStats(ds, f.responses, f.participants);
  const gaps = qs.filter((s) => isScorable(s.q) && s.summary.correctRate !== null).sort((a, b) => a.summary.correctRate! - b.summary.correctRate!).filter((s) => s.summary.correctRate! < 0.7).slice(0, 3);
  const bins = [0, 0.2, 0.4, 0.6, 0.8].map((lo, i) => ({ label: `${lo * 100}-${i === 4 ? 100 : (lo + 0.2) * 100}%`, n: sc.filter((x) => x.pct !== null && x.pct >= lo && (i === 4 ? x.pct <= 1 : x.pct < lo + 0.2)).length }));
  const eng = qs.filter((s) => s.engagement !== null).sort((a, b) => b.engagement! - a.engagement!);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Peserta bergabung" value={p.joined} sub={`${p.responders} menjawab`} />
        <Stat label="Tingkat partisipasi" value={pct(p.rate)} sub="peserta yang menjawab minimal satu pertanyaan" />
        <Stat label="Kelengkapan jawaban" value={pct(p.completion)} sub="jawaban terisi dibanding seluruh pertanyaan" />
        <Stat label="Rata-rata skor pengetahuan" value={pct(mean)} sub={`${sc.length} peserta dinilai`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="mb-2 font-bold">Sebaran skor pengetahuan</h2>{sc.length === 0 ? <p className="text-sm text-muted">Belum ada pertanyaan yang dinilai.</p> : <div className="h-52"><ResponsiveContainer><BarChart data={bins}><CartesianGrid vertical={false} stroke="#dde0ee" /><XAxis dataKey="label" tick={{ fontSize: 12 }} /><YAxis allowDecimals={false} width={28} /><Tooltip formatter={(v) => [v, "Peserta"]} /><Bar dataKey="n" fill="#27379b" radius={[6, 6, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div>}</Card>
        <Card><h2 className="mb-2 font-bold">Kesenjangan pengetahuan</h2>{gaps.length === 0 ? <p className="text-sm text-muted">Tidak ada kesenjangan: semua pertanyaan yang dinilai dijawab benar oleh minimal 70% peserta, atau belum ada pertanyaan yang dinilai.</p> : <ul className="space-y-3">{gaps.map((g) => <li key={g.q.id}><p className="text-sm font-semibold">{g.q.prompt}</p><div className="mt-1 flex items-center gap-2"><div className="h-2.5 flex-1 rounded-full bg-paper"><div className="h-full rounded-full bg-sirih" style={{ width: pct(g.summary.correctRate) }} /></div><span className="w-12 text-right text-sm font-bold">{pct(g.summary.correctRate)}</span></div></li>)}</ul>}<p className="mt-3 text-xs text-muted">Pertanyaan dengan persentase benar di bawah 70%, paling rendah lebih dulu. Topik ini perlu perhatian lanjutan.</p></Card>
      </div>
      {ds.teams.length > 0 && (() => {
        const nm = new Map(ds.teams.map((t) => [t.id, t.name]));
        const teamOf = new Map<string, string>(); for (const x of ds.sessionParticipants) if (x.team_id && !teamOf.has(x.participant_id)) teamOf.set(x.participant_id, nm.get(x.team_id) ?? "");
        const by = new Map<string, { n: number; pts: number; pctSum: number; pctN: number }>();
        for (const pid of f.participants) { const t = teamOf.get(pid); if (!t) continue; const e = by.get(t) ?? { n: 0, pts: 0, pctSum: 0, pctN: 0 }; e.n++; const sc1 = sc.find((x) => x.participant_id === pid); if (sc1) { e.pts += sc1.points; if (sc1.pct !== null) { e.pctSum += sc1.pct; e.pctN++; } } by.set(t, e); }
        return <Card><h2 className="mb-2 font-bold">Per tim</h2><table className="w-full text-sm"><thead><tr className="border-b border-line text-left"><th className="py-1.5">Tim</th><th>Anggota</th><th>Rata-rata poin</th><th>Rata-rata skor benar</th></tr></thead><tbody>{[...by].sort((a, b) => b[1].pts / b[1].n - a[1].pts / a[1].n).map(([t, e]) => <tr key={t} className="border-b border-line"><td className="py-1.5 font-semibold">{t}</td><td>{e.n}</td><td>{num(e.pts / e.n, 1)}</td><td>{e.pctN ? pct(e.pctSum / e.pctN) : "-"}</td></tr>)}</tbody></table></Card>;
      })()}
      <Card><h2 className="mb-2 font-bold">Keterlibatan per pertanyaan</h2><p className="text-sm">Tertinggi: <strong>{eng[0]?.q.prompt.slice(0, 70)}</strong> ({pct(eng[0]?.engagement)}). Terendah: <strong>{eng.at(-1)?.q.prompt.slice(0, 70)}</strong> ({pct(eng.at(-1)?.engagement)}).</p></Card>
    </div>
  );
}

function PerQuestion({ ds, f }: { ds: Dataset; f: F }) {
  const qs = questionStats(ds, f.responses, f.participants);
  return <div className="space-y-4">{qs.map((s, i) => (
    <Card key={s.q.id}>
      <p className="text-xs font-bold text-batik">{i + 1}. {TYPE_INFO[s.q.type].label}, {s.roundTitle}</p><h2 className="mb-1 text-lg font-bold">{s.q.prompt}</h2>
      <p className="mb-3 text-sm text-muted">{s.responders} penjawab{s.engagement !== null ? `, keterlibatan ${pct(s.engagement)}` : ""}{s.summary.correctRate !== null ? `, benar ${pct(s.summary.correctRate)}` : ""}{s.summary.mean !== null ? `, rata-rata ${num(s.summary.mean, 2)}` : ""}</p>
      {s.responders === 0 ? <p className="text-sm text-muted">Belum ada jawaban.</p> : <ResultView q={s.q} s={s.summary} showKey />}
    </Card>))}</div>;
}

function Knowledge({ ds, f, nameOf }: { ds: Dataset; f: F; nameOf: (p: string) => string }) {
  const [fieldId, setFieldId] = useState(ds.demographics[0]?.id ?? "");
  const sc = participantScores(ds, f.responses).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const qs = questionStats(ds, f.responses, f.participants).filter((s) => s.summary.correctRate !== null).sort((a, b) => a.summary.correctRate! - b.summary.correctRate!);
  const groups = fieldId ? byGroup(ds, f, f.responses, fieldId) : [];
  if (!sc.length && !qs.length) return <Empty title="Belum ada pertanyaan yang dinilai">Tambahkan pertanyaan pilihan ganda, benar atau salah, atau jawaban singkat dengan kunci jawaban.</Empty>;
  return (
    <div className="space-y-4">
      <Card><h2 className="mb-2 font-bold">Persentase benar per pertanyaan</h2><div style={{ height: qs.length * 36 + 30 }}><ResponsiveContainer><BarChart data={qs.map((s) => ({ label: s.q.prompt.slice(0, 40), v: Math.round(s.summary.correctRate! * 100), total: s.summary.total }))} layout="vertical" margin={{ right: 30 }}><XAxis type="number" domain={[0, 100]} unit="%" /><YAxis type="category" dataKey="label" width={220} tick={{ fontSize: 12 }} /><Tooltip formatter={(v) => [`${v}%`, "Benar"]} /><Bar dataKey="v" fill="#178a67" radius={6} /></BarChart></ResponsiveContainer></div></Card>
      <Card><h2 className="mb-2 font-bold">Skor peserta</h2><div className="max-h-96 overflow-auto"><table className="w-full text-sm"><thead className="text-left text-muted"><tr><th className="py-1">Peserta</th><th>Benar</th><th>Dijawab</th><th>Persen</th><th>Poin</th></tr></thead><tbody>{sc.map((s) => <tr key={s.participant_id} className="border-t border-line"><td className="py-1.5">{nameOf(s.participant_id)}</td><td>{s.correct}</td><td>{s.answered}</td><td className="font-bold">{pct(s.pct)}</td><td>{s.points}</td></tr>)}</tbody></table></div></Card>
      {ds.demographics.length > 0 && <Card><div className="mb-2 flex flex-wrap items-center gap-3"><h2 className="font-bold">Kinerja per kelompok</h2><Select className="!w-auto" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>{ds.demographics.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></div><table className="w-full text-sm"><thead className="text-left text-muted"><tr><th>Kelompok</th><th>Peserta</th><th>Menjawab</th><th>Persen benar</th></tr></thead><tbody>{groups.map((g) => <tr key={g.group} className="border-t border-line"><td className="py-1.5">{g.group}</td><td>{g.joined}</td><td>{g.responded}</td><td className="font-bold">{pct(g.correctRate)}</td></tr>)}</tbody></table></Card>}
    </div>
  );
}

function PrePost({ ds, rs, filter }: { ds: Dataset; rs: Resp[]; filter: Filter }) {
  const pre0 = ds.rounds.find((r) => r.kind === "pre")?.id ?? ds.rounds[0]?.id, post0 = ds.rounds.find((r) => r.kind === "post")?.id ?? ds.rounds[1]?.id;
  const [pre, setPre] = useState(pre0), [post, setPost] = useState(post0);
  if (ds.rounds.length < 2) return <Empty title="Perlu dua putaran">Tambahkan putaran post-test di halaman aktivitas, dan salin pertanyaan dari pre-test agar bisa dibandingkan.</Empty>;
  const f = applyFilter(ds, rs, { ...filter, roundId: undefined, sessionId: undefined });
  const r = prePost(ds, f.responses, pre, post);
  const cmp = scaleChange(ds, f.responses);
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 sm:grid-cols-2"><Field label="Pre-test"><Select value={pre} onChange={(e) => setPre(e.target.value)}>{ds.rounds.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select></Field><Field label="Post-test"><Select value={post} onChange={(e) => setPost(e.target.value)}>{ds.rounds.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select></Field></Card>
      {r.questions.length === 0 ? <Empty title="Belum ada pertanyaan yang tertaut">Post-test harus dibuat dengan menyalin pertanyaan dari pre-test supaya setiap butir bisa dipasangkan.</Empty> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Rata-rata pre-test" value={pct(r.meanPre, 1)} sub={`${r.pairs.length} peserta mengikuti keduanya`} /><Stat label="Rata-rata post-test" value={pct(r.meanPost, 1)} />
            <Stat label="Kenaikan" value={r.gainPoints === null ? "-" : `${r.gainPoints >= 0 ? "+" : ""}${(r.gainPoints * 100).toFixed(1)} poin`} sub="selisih rata-rata persen benar" /><Stat label="Peningkatan relatif" value={pct(r.improvementPct, 1)} sub="kenaikan dibanding skor awal" />
          </div>
          {r.pairs.length === 0 && <p className="rounded-xl bg-kunyit-soft p-3 text-sm">Belum ada peserta yang tercatat di kedua putaran. Peserta yang memakai perangkat yang sama dan mode identitas bukan anonim per pertanyaan akan dipasangkan otomatis.</p>}
          <Card><h2 className="mb-2 font-bold">Persentase benar per pertanyaan</h2><div className="h-80"><ResponsiveContainer><BarChart data={r.questions.map((x, i) => ({ label: `${i + 1}. ${x.post.prompt.slice(0, 28)}`, Pre: Math.round((x.preRate ?? 0) * 100), Post: Math.round((x.postRate ?? 0) * 100) }))}><CartesianGrid vertical={false} stroke="#dde0ee" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-15} height={60} textAnchor="end" /><YAxis unit="%" domain={[0, 100]} width={44} /><Tooltip /><Legend /><Bar dataKey="Pre" fill="#b9bfd8" radius={[6, 6, 0, 0]} /><Bar dataKey="Post" fill="#27379b" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>
            <p className="mt-2 text-sm text-muted">Peningkatan terbesar: {[...r.questions].sort((a, b) => (b.delta ?? -9) - (a.delta ?? -9))[0]?.post.prompt.slice(0, 60)}. Terendah: {[...r.questions].sort((a, b) => (a.delta ?? 9) - (b.delta ?? 9))[0]?.post.prompt.slice(0, 60)}.</p></Card>
        </>
      )}
      {cmp.length > 0 && <Card><h2 className="mb-2 font-bold">Perubahan penilaian skala antar putaran</h2>{cmp.map((c) => <div key={c.prompt} className="mb-3"><p className="text-sm font-semibold">{c.prompt}</p><p className="text-sm text-muted">{c.rows.map((x) => `${x.round}: ${num(x.mean, 2)} (n=${x.n})`).join("  →  ")}</p></div>)}</Card>}
    </div>
  );
}

function Participation({ ds, f }: { ds: Dataset; f: F }) {
  const [fieldId, setFieldId] = useState(ds.demographics[0]?.id ?? "");
  const qs = questionStats(ds, f.responses, f.participants);
  const groups = fieldId ? byGroup(ds, f, f.responses, fieldId) : [];
  return (
    <div className="space-y-4">
      <Card><h2 className="mb-2 font-bold">Keterlibatan per pertanyaan</h2><div style={{ height: qs.length * 34 + 30 }}><ResponsiveContainer><BarChart layout="vertical" data={qs.map((s, i) => ({ label: `${i + 1}. ${s.q.prompt.slice(0, 36)}`, v: Math.round((s.engagement ?? 0) * 100) }))} margin={{ right: 30 }}><XAxis type="number" domain={[0, 100]} unit="%" /><YAxis type="category" dataKey="label" width={230} tick={{ fontSize: 12 }} /><Tooltip formatter={(v) => [`${v}%`, "Menjawab"]} /><Bar dataKey="v" fill="#27379b" radius={6} /></BarChart></ResponsiveContainer></div></Card>
      {ds.demographics.length > 0 && <Card><div className="mb-2 flex flex-wrap items-center gap-3"><h2 className="font-bold">Partisipasi per kelompok</h2><Select className="!w-auto" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>{ds.demographics.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></div><table className="w-full text-sm"><thead className="text-left text-muted"><tr><th>Kelompok</th><th>Bergabung</th><th>Menjawab</th><th>Tingkat partisipasi</th></tr></thead><tbody>{groups.map((g) => <tr key={g.group} className="border-t border-line"><td className="py-1.5">{g.group}</td><td>{g.joined}</td><td>{g.responded}</td><td className="font-bold">{pct(g.rate)}</td></tr>)}</tbody></table></Card>}
    </div>
  );
}

function Open({ ds, f, onSync }: { ds: Dataset; f: F; onSync: (codebook: Dataset["codebook"], codes: Dataset["codes"]) => void }) {
  const openQs = ds.questions.filter((q) => ["open", "wordcloud", "short", "qna"].includes(q.type));
  const [qid, setQid] = useState(openQs[0]?.id ?? ""); const [term, setTerm] = useState(""); const [codeFilter, setCodeFilter] = useState("");
  const [codebook, setCodebook] = useState(ds.codebook); const [codes, setCodes] = useState(ds.codes);
  const [newCode, setNewCode] = useState(""); const [err, setErr] = useState(""); const [applying, setApplying] = useState(false);
  useEffect(() => { onSync(codebook, codes); }, [codebook, codes]);
  if (!openQs.length) return <Empty title="Tidak ada pertanyaan terbuka">Tambahkan pertanyaan terbuka atau awan kata untuk menjelajahi jawaban teks di sini.</Empty>;
  const q = openQs.find((x) => x.id === qid) ?? openQs[0];
  const s = questionStats(ds, f.responses, f.participants).find((x) => x.q.id === q.id)!;
  const words = s.summary.words;
  const codesOf = (rid: string) => codes.filter((c) => c.response_id === rid).map((c) => c.code_id);
  const rows = f.responses.filter((r) => r.question_id === q.id).map((r) => ({ id: r.id, text: answerText(q, r.answer) })).reverse()
    .filter((r) => r.text.toLowerCase().includes(term.toLowerCase()) && (!codeFilter || (codeFilter === "_none" ? codesOf(r.id).length === 0 : codesOf(r.id).includes(codeFilter))));
  const countOf = (cid: string) => new Set(codes.filter((c) => c.code_id === cid && f.responses.some((r) => r.id === c.response_id && r.question_id === q.id)).map((c) => c.response_id)).size;

  const run = async (fn: () => Promise<unknown>) => { setErr(""); try { await fn(); } catch (e: any) { setErr(e.message); } };
  const addCode = () => run(async () => { const c = await api(`/api/activities/${ds.activity.id}/codebook`, { method: "POST", body: { label: newCode } }); setCodebook((cb) => [...cb, { ...c, keywords: "" }]); setNewCode(""); });
  const delCode = (cid: string) => { if (!confirm("Hapus kode ini dari semua jawaban?")) return; run(async () => { await api(`/api/activities/${ds.activity.id}/codebook/${cid}`, { method: "DELETE" }); setCodebook((cb) => cb.filter((c) => c.id !== cid)); setCodes((cs) => cs.filter((c) => c.code_id !== cid)); if (codeFilter === cid) setCodeFilter(""); }); };
  const saveKeywords = (cid: string, keywords: string) => run(async () => {
    await api(`/api/activities/${ds.activity.id}/codebook/${cid}`, { method: "PATCH", body: { keywords } });
    setCodebook((cb) => cb.map((c) => (c.id === cid ? { ...c, keywords: keywords.trim() } : c)));
  });
  const allRows = f.responses.filter((r) => r.question_id === q.id).map((r) => ({ id: r.id, text: answerText(q, r.answer) }));
  const sugg = suggestCodes(codebook, allRows, codes);
  const phrases = topPhrases(allRows.map((r) => r.text));
  const applyAll = async () => {
    setApplying(true); setErr("");
    try {
      let next = [...codes];
      for (const [rid, add] of sugg) {
        const merged = [...new Set([...next.filter((c) => c.response_id === rid).map((c) => c.code_id), ...add])];
        await api(`/api/responses/${rid}/codes`, { method: "PUT", body: { codeIds: merged } });
        next = [...next.filter((c) => c.response_id !== rid), ...merged.map((code_id) => ({ response_id: rid, code_id }))];
        setCodes(next);
      }
    } catch (e: any) { setErr(e.message); } finally { setApplying(false); }
  };
  const toggle = (rid: string, cid: string) => run(async () => {
    const cur = codesOf(rid); const next = cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid];
    await api(`/api/responses/${rid}/codes`, { method: "PUT", body: { codeIds: next } });
    setCodes((cs) => [...cs.filter((c) => c.response_id !== rid), ...next.map((code_id) => ({ response_id: rid, code_id }))]);
  });

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 md:grid-cols-3"><Field label="Pertanyaan"><Select value={q.id} onChange={(e) => { setQid(e.target.value); setCodeFilter(""); }}>{openQs.map((x) => <option key={x.id} value={x.id}>{x.prompt.slice(0, 80)}</option>)}</Select></Field><Field label="Cari kata atau frasa"><Input value={term} onChange={(e) => setTerm(e.target.value)} /></Field>
        <Field label="Saring menurut kode"><Select value={codeFilter} onChange={(e) => setCodeFilter(e.target.value)}><option value="">Semua jawaban</option><option value="_none">Belum diberi kode</option>{codebook.map((c) => <option key={c.id} value={c.id}>{c.label} ({countOf(c.id)})</option>)}</Select></Field></Card>
      {err && <ErrorNote>{err}</ErrorNote>}
      <Card>
        <h2 className="mb-1 font-bold">Kode tema</h2>
        <p className="mb-2 text-sm text-muted">Buat kode tema, lalu tandai jawaban dengan kode yang sesuai. Satu jawaban boleh memiliki beberapa kode. Pengodean dilakukan manual oleh fasilitator dan tidak mengubah jawaban asli.</p>
        <div className="flex flex-wrap items-center gap-2">
          {codebook.map((c) => <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-batik-soft py-1 pl-3 pr-1 text-sm font-semibold text-batik">{c.label} <span className="text-xs text-muted">{countOf(c.id)}</span><button onClick={() => delCode(c.id)} className="rounded-full px-2 text-muted hover:text-sirih" aria-label={`Hapus kode ${c.label}`}>×</button></span>)}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newCode.trim()) addCode(); }}><Input value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Kode baru" maxLength={60} aria-label="Nama kode baru" /><Button size="sm" type="submit" disabled={!newCode.trim()}>Tambah kode</Button></form>
        </div>
        {phrases.length > 0 && <div className="mt-3"><p className="mb-1 text-xs text-muted">Frasa yang sering muncul. Klik untuk memakainya sebagai nama kode baru.</p><div className="flex flex-wrap gap-1.5">{phrases.map((p) => <button key={p.text} type="button" onClick={() => setNewCode(p.text)} className="rounded-full border border-dashed border-batik/50 px-2.5 py-0.5 text-xs font-semibold text-batik">{p.text} ({p.count})</button>)}</div></div>}
        {codebook.length > 0 && (
          <details className="mt-3 rounded-xl bg-paper p-3">
            <summary className="cursor-pointer text-sm font-semibold">Kata kunci untuk saran kode</summary>
            <p className="my-2 text-xs text-muted">Isi kata kunci per kode, dipisah koma. Cocok pada kata utuh atau frasa, tanpa membedakan huruf besar. Akhiran * mencocokkan awalan kata (misalnya latih*). Ini pencocokan teks sederhana, bukan AI, dan Anda yang memutuskan saran mana yang dipakai.</p>
            <ul className="space-y-2">{codebook.map((c) => <li key={c.id} className="flex items-center gap-2"><span className="w-28 shrink-0 truncate text-sm font-semibold">{c.label}</span><Input defaultValue={c.keywords} maxLength={500} placeholder="contoh: waktu, durasi, kurang lama" aria-label={`Kata kunci untuk kode ${c.label}`} onBlur={(e) => saveKeywords(c.id, e.target.value)} /></li>)}</ul>
            <div className="mt-3 flex items-center gap-3"><Button size="sm" variant="secondary" disabled={sugg.size === 0 || applying} onClick={applyAll}>{applying ? "Menerapkan…" : `Terapkan ${sugg.size} saran`}</Button><span className="text-xs text-muted">{sugg.size === 0 ? "Tidak ada saran baru untuk pertanyaan ini." : "Saran muncul sebagai kode bergaris putus pada tiap jawaban di bawah."}</span></div>
          </details>
        )}
      </Card>
      {words.length > 0 && <Card><h2 className="mb-1 font-bold">Kata kunci yang sering muncul</h2><WordCloud words={words} /><p className="text-xs text-muted">Klik kata untuk menyaring daftar jawaban.</p><div className="mt-2 flex flex-wrap gap-1.5">{words.slice(0, 15).map((w) => <button key={w.text} onClick={() => setTerm(w.text)} className="rounded-full bg-batik-soft px-3 py-1 text-xs font-semibold text-batik">{w.text} ({w.count})</button>)}</div></Card>}
      <Card><h2 className="mb-2 font-bold">{rows.length} jawaban{term ? ` mengandung "${term}"` : ""}</h2>
        <p className="mb-2 text-xs text-muted">Jawaban yang baru masuk dari sesi berlangsung muncul setelah data dimuat ulang.</p>
        <ul className="max-h-[36rem] space-y-2 overflow-auto">{rows.map((r) => (
          <li key={r.id} className="rounded-xl bg-paper px-3.5 py-2.5 text-sm"><p>{r.text}</p>
            {codebook.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Kode untuk jawaban ini">{codebook.map((c) => { const on = codesOf(r.id).includes(c.id); const suggested = !on && !!sugg.get(r.id)?.includes(c.id); return <button key={c.id} aria-pressed={on} title={suggested ? "Saran berdasarkan kata kunci. Klik untuk menerapkan." : undefined} onClick={() => toggle(r.id, c.id)} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${on ? "border-batik bg-batik text-white" : suggested ? "border-dashed border-batik bg-batik-soft text-batik" : "border-line bg-white text-muted"}`}>{c.label}{suggested ? " (saran)" : ""}</button>; })}</div>}
          </li>))}</ul>
      </Card>
    </div>
  );
}

const METRIC_LABEL: Record<IndicatorMetric, string> = {
  correct_rate: "Persentase jawaban benar",
  mean: "Rata-rata skala",
  top_box: "Persentase nilai tinggi (setuju)",
  option_share: "Persentase memilih satu opsi",
  response_rate: "Tingkat partisipasi pada pertanyaan",
};
const isShare = (m: IndicatorMetric) => m !== "mean";

function Indicators({ ds, f, onSync }: { ds: Dataset; f: F; onSync: (i: Indicator[]) => void }) {
  const [list, setList] = useState<Indicator[]>(ds.indicators);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", metric: "correct_rate" as IndicatorMetric, question_id: "", param: "", target: "80", direction: "gte" as "gte" | "lte" });
  useEffect(() => { onSync(list); }, [list]);
  const qs = ds.questions.filter((q) => METRIC_FOR[form.metric](q));
  const q = ds.questions.find((x) => x.id === form.question_id);
  const qLabel = (id: string | null) => (id ? `${ds.questions.findIndex((x) => x.id === id) + 1}. ${ds.questions.find((x) => x.id === id)?.prompt.slice(0, 60)}` : "-");
  const fmtVal = (i: Indicator, v: number | null) => (v === null ? "-" : isShare(i.metric) ? pct(v, 1) : num(v, 2));
  const fmtTarget = (i: Indicator) => `${i.direction === "gte" ? "minimal" : "maksimal"} ${isShare(i.metric) ? pct(i.target) : num(i.target, 2)}`;

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const share = isShare(form.metric);
      const body = { name: form.name, metric: form.metric, question_id: form.question_id || null, param: form.param === "" ? null : Number(form.param), target: share ? Number(form.target) / 100 : Number(form.target), direction: form.direction };
      const r = await api(`/api/activities/${ds.activity.id}/indicators`, { method: "POST", body });
      setList([...list, { ...body, id: r.id } as Indicator]); setForm({ ...form, name: "" });
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const del = async (id: string) => { if (!confirm("Hapus indikator ini?")) return; try { await api(`/api/activities/${ds.activity.id}/indicators/${id}`, { method: "DELETE" }); setList(list.filter((i) => i.id !== id)); } catch (x: any) { setErr(x.message); } };

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 font-bold">Capaian indikator</h2>
        <p className="mb-3 text-sm text-muted">Nilai dihitung dari data pada filter yang sedang aktif, memakai jawaban pertama tiap peserta.</p>
        {list.length === 0 ? <p className="text-sm text-muted">Belum ada indikator. Tambahkan di bawah, misalnya "Minimal 80% peserta menjawab benar pertanyaan 3".</p> : (
          <table className="w-full text-sm"><thead><tr className="border-b border-line text-left"><th className="py-1.5">Indikator</th><th>Pertanyaan</th><th>Nilai</th><th>Target</th><th>Status</th><th /></tr></thead><tbody>
            {list.map((i) => { const r = evalIndicator(ds, f.responses, f.participants, i); return (
              <tr key={i.id} className="border-b border-line align-top"><td className="py-2 pr-2 font-semibold">{i.name}<div className="text-xs font-normal text-muted">{METRIC_LABEL[i.metric]}</div></td><td className="pr-2 text-muted">{qLabel(i.question_id)}</td>
                <td className="font-bold tabular-nums">{fmtVal(i, r.value)}<div className="text-xs font-normal text-muted">n = {r.n}</div></td><td>{fmtTarget(i)}</td>
                <td>{r.met === null ? <span className="text-muted">Belum ada data</span> : r.met ? <span className="rounded-full bg-daun-soft px-2.5 py-0.5 text-xs font-bold text-daun">Tercapai</span> : <span className="rounded-full bg-sirih-soft px-2.5 py-0.5 text-xs font-bold text-sirih">Belum tercapai</span>}</td>
                <td className="text-right"><Button variant="ghost" size="sm" onClick={() => del(i.id)} aria-label={`Hapus ${i.name}`}>Hapus</Button></td></tr>); })}
          </tbody></table>)}
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Tambah indikator</h2>
        <form onSubmit={add} className="grid gap-3 md:grid-cols-2">
          <Field label="Nama indikator"><Input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Pemahaman materi" /></Field>
          <Field label="Jenis ukuran"><Select value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value as IndicatorMetric, question_id: "", param: "", target: e.target.value === "mean" ? "4" : "80" })}>{(Object.keys(METRIC_LABEL) as IndicatorMetric[]).map((m) => <option key={m} value={m}>{METRIC_LABEL[m]}</option>)}</Select></Field>
          <Field label="Pertanyaan"><Select required value={form.question_id} onChange={(e) => setForm({ ...form, question_id: e.target.value, param: "" })}><option value="">Pilih pertanyaan</option>{qs.map((x) => <option key={x.id} value={x.id}>{ds.questions.indexOf(x) + 1}. {x.prompt.slice(0, 70)}</option>)}</Select></Field>
          {form.metric === "top_box" && <Field label="Nilai minimal yang dihitung" hint="Misalnya 4 pada skala 1 sampai 5."><Input required type="number" value={form.param} onChange={(e) => setForm({ ...form, param: e.target.value })} /></Field>}
          {form.metric === "option_share" && <Field label="Opsi yang dihitung"><Select required value={form.param} onChange={(e) => setForm({ ...form, param: e.target.value })}><option value="">Pilih opsi</option>{(q ? (q.type === "tf" ? ["Benar", "Salah"] : q.type === "ynm" ? ["Ya", "Tidak", "Mungkin"] : q.config.options ?? []) : []).map((o, i) => <option key={i} value={i}>{o}</option>)}</Select></Field>}
          <Field label={isShare(form.metric) ? "Target (persen)" : "Target (nilai rata-rata)"}><Input required type="number" step="any" min={0} max={isShare(form.metric) ? 100 : undefined} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></Field>
          <Field label="Arah target"><Select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as "gte" | "lte" })}><option value="gte">Minimal sebesar target</option><option value="lte">Maksimal sebesar target</option></Select></Field>
          <div className="md:col-span-2"><ErrorNote>{err}</ErrorNote><Button disabled={busy}>{busy ? "Menyimpan…" : "Tambah indikator"}</Button></div>
        </form>
      </Card>
    </div>
  );
}
