import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { loadAll } from "./Results";
import { num, pct } from "../lib/id";
import { applyFilter, evalIndicator, participantScores, participation, questionStats, type Dataset, type Resp } from "../../shared/analytics";
import { isScorable } from "../../shared/questions";
import { Button, Card, Empty, ErrorNote, Loading } from "../components/ui";

type Loaded = { ds: Dataset; rs: Resp[] };
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Side-by-side view of several activities. Questions are matched by identical text, indicators by identical name. */
export default function Compare() {
  const [list, setList] = useState<{ id: string; title: string; planned_at: string | null }[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [data, setData] = useState<Loaded[] | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api("/api/activities").then((r) => setList(r.activities)).catch((e) => setErr(e.message)); }, []);
  const toggle = (id: string) => { setData(null); setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length >= 4 ? picked : [...picked, id]); };
  const run = async () => { setBusy(true); setErr(""); try { setData(await Promise.all(picked.map(loadAll))); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };

  const cols = (data ?? []).map(({ ds, rs }) => {
    const f = applyFilter(ds, rs, {});
    const p = participation(ds, f.responses, f);
    const sc = participantScores(ds, f.responses);
    return { ds, f, p, mean: sc.length ? sc.reduce((s, x) => s + (x.pct ?? 0), 0) / sc.length : null, scored: sc.length, qs: questionStats(ds, f.responses, f.participants) };
  });
  const qKeys = [...new Set(cols.flatMap((c) => c.qs.map((s) => norm(s.q.prompt))))].filter((k) => cols.filter((c) => c.qs.some((s) => norm(s.q.prompt) === k)).length >= 2);
  const iKeys = [...new Set(cols.flatMap((c) => c.ds.indicators.map((i) => norm(i.name))))];

  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-extrabold">Perbandingan aktivitas</h1><p className="text-sm text-muted">Pilih 2 sampai 4 aktivitas, misalnya pelatihan di lokasi berbeda atau dari periode berbeda.</p></div>
      <ErrorNote>{err}</ErrorNote>
      {!list ? <Loading /> : list.length < 2 ? <Empty title="Perlu minimal dua aktivitas">Buat dan jalankan lebih dari satu aktivitas untuk membandingkannya di sini.</Empty> : (
        <Card>
          <ul className="grid gap-2 md:grid-cols-2">{list.map((a) => <li key={a.id}><label className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[#27379b]" checked={picked.includes(a.id)} onChange={() => toggle(a.id)} disabled={!picked.includes(a.id) && picked.length >= 4} />{a.title}</label></li>)}</ul>
          <Button className="mt-3" disabled={picked.length < 2 || busy} onClick={run}>{busy ? "Memuat data…" : "Bandingkan"}</Button>
        </Card>
      )}
      {data && (
        <>
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-bold">Ringkasan</h2>
            <table className="w-full min-w-[32rem] text-sm"><thead><tr className="border-b-2 border-ink text-left"><th className="py-1.5">Ukuran</th>{cols.map((c) => <th key={c.ds.activity.id}>{c.ds.activity.title}</th>)}</tr></thead><tbody>
              {([["Jumlah sesi", (c) => String(c.ds.sessions.length)], ["Peserta bergabung", (c) => String(c.p.joined)], ["Tingkat partisipasi", (c) => pct(c.p.rate)], ["Kelengkapan jawaban", (c) => pct(c.p.completion)], ["Rata-rata skor pengetahuan", (c) => (c.scored ? `${pct(c.mean)} (n=${c.scored})` : "-")]] as [string, (c: (typeof cols)[number]) => string][]).map(([label, fn]) => <tr key={label} className="border-b border-line"><th className="py-1.5 text-left font-semibold">{label}</th>{cols.map((c) => <td key={c.ds.activity.id}>{fn(c)}</td>)}</tr>)}
            </tbody></table>
          </Card>
          <Card className="overflow-x-auto">
            <h2 className="mb-1 font-bold">Pertanyaan yang sama</h2>
            <p className="mb-2 text-xs text-muted">Pertanyaan dicocokkan dari teks yang identik. Persentase benar untuk pertanyaan bernilai, rata-rata untuk skala.</p>
            {qKeys.length === 0 ? <p className="text-sm text-muted">Tidak ada pertanyaan dengan teks yang sama di aktivitas yang dipilih.</p> : (
              <table className="w-full min-w-[32rem] text-sm"><thead><tr className="border-b-2 border-ink text-left"><th className="py-1.5">Pertanyaan</th>{cols.map((c) => <th key={c.ds.activity.id}>{c.ds.activity.title}</th>)}</tr></thead><tbody>
                {qKeys.map((k) => <tr key={k} className="border-b border-line align-top"><td className="py-1.5 pr-3">{cols.flatMap((c) => c.qs).find((s) => norm(s.q.prompt) === k)!.q.prompt}</td>{cols.map((c) => { const s = c.qs.find((x) => norm(x.q.prompt) === k); if (!s || s.responders === 0) return <td key={c.ds.activity.id} className="text-muted">-</td>; return <td key={c.ds.activity.id} className="tabular-nums">{isScorable(s.q) && s.summary.correctRate !== null ? pct(s.summary.correctRate) : s.summary.mean !== null ? num(s.summary.mean, 2) : `${s.responders} penjawab`}<span className="block text-xs text-muted">n = {s.responders}</span></td>; })}</tr>)}
              </tbody></table>)}
          </Card>
          {iKeys.length > 0 && (
            <Card className="overflow-x-auto">
              <h2 className="mb-1 font-bold">Indikator M&amp;E</h2>
              <p className="mb-2 text-xs text-muted">Indikator dicocokkan dari nama yang sama. Targetnya bisa berbeda antar aktivitas.</p>
              <table className="w-full min-w-[32rem] text-sm"><thead><tr className="border-b-2 border-ink text-left"><th className="py-1.5">Indikator</th>{cols.map((c) => <th key={c.ds.activity.id}>{c.ds.activity.title}</th>)}</tr></thead><tbody>
                {iKeys.map((k) => <tr key={k} className="border-b border-line"><td className="py-1.5 pr-3 font-semibold">{cols.flatMap((c) => c.ds.indicators).find((i) => norm(i.name) === k)!.name}</td>{cols.map((c) => { const i = c.ds.indicators.find((x) => norm(x.name) === k); if (!i) return <td key={c.ds.activity.id} className="text-muted">-</td>; const r = evalIndicator(c.ds, c.f.responses, c.f.participants, i); const share = i.metric !== "mean"; return <td key={c.ds.activity.id} className="tabular-nums">{r.value === null ? "-" : share ? pct(r.value, 1) : num(r.value, 2)} <span className={r.met ? "text-daun" : "text-sirih"}>{r.met === null ? "" : r.met ? "tercapai" : "belum"}</span><span className="block text-xs text-muted">target {share ? pct(i.target) : num(i.target, 2)}, n = {r.n}</span></td>; })}</tr>)}
              </tbody></table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
