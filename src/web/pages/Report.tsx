import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { loadAll } from "./Results";
import { fmtDate, num, pct, ROUND_KIND, TYPE_INFO } from "../lib/id";
import { applyFilter, participantScores, participation, prePost, questionStats, type Dataset, type Resp } from "../../shared/analytics";
import { isScorable } from "../../shared/questions";
import { Button, ErrorNote, Loading } from "../components/ui";
import { ResultView } from "../questions/ResultView";

/** Printable report. Everything is computed from stored responses; no text is generated beyond the figures themselves. */
export default function Report() {
  const { id } = useParams(); const [sp] = useSearchParams();
  const [d, setD] = useState<{ ds: Dataset; rs: Resp[] } | null>(null); const [err, setErr] = useState("");
  useEffect(() => { loadAll(id!).then(setD).catch((e) => setErr(e.message)); }, [id]);
  const sessionId = sp.get("sesi") ?? undefined;
  const f = useMemo(() => (d ? applyFilter(d.ds, d.rs, { sessionId }) : null), [d, sessionId]);
  if (err) return <ErrorNote>{err}</ErrorNote>;
  if (!d || !f) return <Loading />;
  const { ds } = d;
  const p = participation(ds, f.responses, f);
  const sc = participantScores(ds, f.responses);
  const mean = sc.length ? sc.reduce((s, x) => s + (x.pct ?? 0), 0) / sc.length : null;
  const qs = questionStats(ds, f.responses, f.participants);
  const pre = ds.rounds.find((r) => r.kind === "pre")?.id, post = ds.rounds.find((r) => r.kind === "post")?.id;
  const pp = pre && post ? prePost(ds, applyFilter(ds, d.rs, {}).responses, pre, post) : null;
  const sess = sessionId ? ds.sessions.find((s) => s.id === sessionId) : null;

  return (
    <div className="mx-auto max-w-3xl bg-white p-6 print:p-0 print:text-[11pt]">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link to={`/app/aktivitas/${id}/hasil`} className="text-sm font-semibold text-batik">Kembali ke hasil</Link>
        <Button onClick={() => window.print()}>Cetak atau simpan PDF</Button>
      </div>
      <header className="border-b-4 border-batik pb-4">
        <p className="text-sm font-semibold text-muted">Laporan aktivitas</p>
        <h1 className="text-3xl font-extrabold">{ds.activity.title}</h1>
        <p className="mt-2 text-sm text-muted">{sess ? `Sesi ${sess.join_code}` : `${ds.sessions.length} sesi`}. Dibuat {fmtDate(new Date().toISOString())}.</p>
      </header>

      <section className="mt-5 break-inside-avoid">
        <h2 className="mb-2 text-xl font-extrabold">Ringkasan</h2>
        <table className="w-full text-sm"><tbody>
          {[["Peserta bergabung", String(p.joined)], ["Peserta yang menjawab", `${p.responders} (${pct(p.rate)})`], ["Kelengkapan jawaban", pct(p.completion)], ["Rata-rata skor pengetahuan", sc.length ? `${pct(mean)} dari ${sc.length} peserta dinilai` : "Tidak ada pertanyaan yang dinilai"], ["Jumlah jawaban tersimpan", String(f.responses.length)]].map(([a, b]) => <tr key={a} className="border-b border-line"><th className="w-1/2 py-1.5 text-left font-semibold">{a}</th><td>{b}</td></tr>)}
        </tbody></table>
      </section>

      {pp && pp.questions.length > 0 && (
        <section className="mt-6 break-inside-avoid">
          <h2 className="mb-2 text-xl font-extrabold">Pre-test dan post-test</h2>
          <p className="text-sm">{pp.pairs.length} peserta tercatat mengikuti keduanya. Rata-rata pre-test {pct(pp.meanPre, 1)}, post-test {pct(pp.meanPost, 1)}, selisih {pp.gainPoints === null ? "-" : `${pp.gainPoints >= 0 ? "+" : ""}${(pp.gainPoints * 100).toFixed(1)} poin`}.</p>
          <table className="mt-2 w-full text-sm"><thead><tr className="border-b-2 border-ink text-left"><th className="py-1">Pertanyaan</th><th className="w-16">Pre</th><th className="w-16">Post</th><th className="w-16">Selisih</th></tr></thead><tbody>
            {pp.questions.map((x) => <tr key={x.post.id} className="border-b border-line align-top"><td className="py-1 pr-2">{x.post.prompt}</td><td>{pct(x.preRate)}</td><td>{pct(x.postRate)}</td><td>{x.delta === null ? "-" : `${x.delta >= 0 ? "+" : ""}${(x.delta * 100).toFixed(0)}`}</td></tr>)}
          </tbody></table>
          <p className="mt-2 text-xs text-muted">Peserta dipasangkan dari perangkat yang sama. Hasil ini deskriptif dan belum menguji signifikansi statistik.</p>
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-xl font-extrabold">Hasil per pertanyaan</h2>
        <div className="space-y-5">
          {qs.map((s, i) => (
            <article key={s.q.id} className="break-inside-avoid border-b border-line pb-4">
              <p className="text-xs font-semibold text-muted">{s.roundTitle} ({ROUND_KIND[ds.rounds.find((r) => r.id === s.q.round_id)?.kind ?? "other"] ?? ""}), {TYPE_INFO[s.q.type].label}</p>
              <h3 className="font-bold">{i + 1}. {s.q.prompt}</h3>
              <p className="mb-1 text-sm text-muted">{s.responders} penjawab{s.summary.correctRate !== null && isScorable(s.q) ? `, ${pct(s.summary.correctRate)} benar` : ""}{s.summary.mean !== null ? `, rata-rata ${num(s.summary.mean, 2)}` : ""}</p>
              {s.responders === 0 ? <p className="text-sm text-muted">Tidak ada jawaban.</p> : <ResultView q={{ ...s.q, correct: s.q.correct }} s={{ ...s.summary, texts: s.summary.texts.slice(-30) }} showKey />}
            </article>
          ))}
        </div>
      </section>
      <footer className="mt-6 border-t border-line pt-2 text-xs text-muted">Nama peserta tidak disertakan dalam laporan ini. Jawaban terbuka ditampilkan paling banyak 30 terbaru per pertanyaan; data lengkap tersedia pada ekspor.</footer>
    </div>
  );
}
