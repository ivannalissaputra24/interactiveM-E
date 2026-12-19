import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { api } from "../lib/api";
import { joinUrl, useNow, useRoom, wsBase } from "../lib/hooks";
import { TYPE_INFO } from "../lib/id";
import { Button, ErrorNote, Loading } from "../components/ui";
import { ResultView } from "../questions/ResultView";
import { QnaList } from "../questions/QnaList";
import { TeamBoard } from "./Play";
import type { HostCmd, RoomState } from "../../shared/messages";

function RaceBoard({ rows }: { rows: { rank: number; name: string; points: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.points));
  const racers = rows.slice(0, 8);
  return <section className="race-track" aria-label="Balapan peringkat peserta">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-[.16em] text-batik">Live challenge</p><h2 className="text-lg font-extrabold">Balapan menuju garis finis</h2></div><span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-muted">🏁 Top {racers.length}</span></div>
    <div className="relative">
      <div className="finish-line" aria-hidden="true" />
      {racers.map((r, i) => {
        const progress = Math.max(4, Math.min(86, (r.points / top) * 86));
        return <div key={`${r.rank}-${r.name}`} className="race-lane">
          <div className="race-progress" style={{ width: `${progress}%` }} />
          <motion.div className="race-runner" initial={false} animate={{ left: `${progress}%` }} transition={{ type: "spring", stiffness: 65, damping: 16 }}>
            <span className="race-car" aria-hidden="true">{["🏎️","🚙","🚕","🚗","🏁"][i % 5]}</span>
            <span className="race-name">{r.name}</span>
          </motion.div>
        </div>;
      })}
    </div>
    <p className="mt-2 text-[11px] text-muted">Posisi kendaraan mengikuti poin kumulatif. Peringkat resmi tetap ditentukan oleh skor pada leaderboard.</p>
  </section>;
}

function Countdown({ s, offset }: { s: RoomState; offset: number }) {
  const now = useNow(200);
  if (s.qState !== "open" || !s.closesAt) return null;
  const left = Math.max(0, Math.ceil((s.closesAt - (now + offset)) / 1000));
  return <span className={`tabular-nums text-5xl font-extrabold ${left <= 5 ? "text-sirih" : "text-batik"}`} aria-live="off">{left}</span>;
}

export default function Host() {
  const { id } = useParams();
  const [meta, setMeta] = useState<any>(null); const [err, setErr] = useState(""); const [qr, setQr] = useState(""); const [present, setPresent] = useState(false);
  useEffect(() => { api(`/api/sessions/${id}`).then(setMeta).catch((e) => setErr(e.message)); }, [id]);
  const code = meta?.session.join_code as string | undefined;
  const { state: s, link, sock } = useRoom(code ? `${wsBase()}/api/ws/${code}?role=host` : null);
  useEffect(() => { if (code) QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360, color: { dark: "#151a33", light: "#ffffff" } }).then(setQr); }, [code]);
  const send = (m: HostCmd) => sock.current?.send(m);
  const autoAdvanced = useRef<number | null>(null);
  // Game sessions open their first question and advance after each closed question.
  // FGD sessions remain under facilitator control.
  useEffect(() => {
    if (!s || s.status !== "live" || s.experienceMode !== "game") return;
    if (s.qState === "idle") { send({ t: "host.open" }); return; }
    if (s.qState === "open") {
      autoAdvanced.current = null;
      if (s.participantCount > 0 && s.answeredCount >= s.participantCount) send({ t: "host.close" });
      return;
    }
    if (s.qState === "closed" && s.qIndex < s.questionCount - 1 && autoAdvanced.current !== s.qIndex) {
      autoAdvanced.current = s.qIndex;
      const timer = window.setTimeout(() => {
        send({ t: "host.goto", index: s.qIndex + 1 });
        window.setTimeout(() => send({ t: "host.open" }), 350);
      }, 1800);
      return () => window.clearTimeout(timer);
    }
  }, [s?.status, s?.experienceMode, s?.qState, s?.qIndex, s?.questionCount, s?.answeredCount, s?.participantCount]);

  if (err) return <div className="p-6"><ErrorNote>{err}</ErrorNote></div>;
  if (!meta || !s) return <Loading />;
  const q = s.question; const offset = sock.current?.offset ?? 0;
  const gam = s.settings.gamification;

  if (s.mode === "survey") {
    return (
      <div className="min-h-dvh bg-paper p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-muted">{meta.activity.title}</p><h1 className="text-3xl font-extrabold">Survei mandiri {s.status === "ended" ? "(selesai)" : "(terbuka)"}</h1></div>
            <div className="flex gap-2"><Link to={`/app/aktivitas/${meta.activity.id}`} className="inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-batik">Kembali</Link>{s.status === "live" && <Button variant="danger" onClick={() => confirm("Tutup survei? Peserta tidak bisa menjawab lagi.") && send({ t: "host.end" })}>Tutup survei</Button>}</div></div>
          <div className="grid gap-5 md:grid-cols-[1fr_auto]">
            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="text-sm text-muted">Bagikan tautan ini atau kode sesi. Peserta menjawab semua pertanyaan sendiri, tanpa menunggu fasilitator.</p>
              <p className="mt-2 break-all rounded-xl bg-paper p-3 font-mono text-sm">{joinUrl(code!)}</p>
              <p className="mt-2 text-sm">Kode: <span className="font-mono text-lg font-bold text-batik">{code}</span>. <strong>{s.online}</strong> terhubung, <strong>{s.participantCount}</strong> bergabung.</p>
            </div>
            {qr && <div className="rounded-2xl bg-white p-3 text-center"><img src={qr} alt={`Kode QR survei ${code}`} className="h-40 w-40" /></div>}
          </div>
          <div className="rounded-2xl border border-line bg-white p-5">
            <h2 className="mb-3 font-bold">Jumlah penjawab per pertanyaan</h2>
            <ul className="space-y-2">{s.outline.map((o, i) => { const n = s.surveyCounts?.[o.id] ?? 0; const w = s.participantCount ? Math.min(100, Math.round((n / s.participantCount) * 100)) : 0; return (
              <li key={o.id}><div className="flex justify-between gap-3 text-sm"><span className="truncate">{i + 1}. {o.prompt}</span><span className="tabular-nums font-bold">{n}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-paper"><div className="h-full bg-batik" style={{ width: `${w}%` }} /></div></li>); })}</ul>
          </div>
          <Link to={`/app/aktivitas/${meta.activity.id}/hasil?sesi=${id}`} className="text-sm font-semibold text-batik underline">Lihat hasil lengkap</Link>
        </div>
      </div>
    );
  }

  // ---- Lobby: the join screen is the memorable moment ----
  if (s.status === "lobby") {
    return (
      <div className="kawung grid min-h-dvh place-items-center p-6 text-white">
        <div className="grid w-full max-w-5xl items-center gap-10 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-lg font-semibold text-white/80">{meta.activity.title}</p>
            <h1 className="mt-2 text-3xl font-extrabold md:text-5xl">Gabung dari ponsel Anda</h1>
            <p className="mt-4 text-xl">Buka <strong className="text-kunyit">{location.host}/gabung</strong> lalu masukkan kode:</p>
            <div className="mt-5 flex gap-2" aria-label={`Kode sesi ${code}`}>
              {code!.split("").map((c, i) => <span key={i} className="grid h-20 w-14 place-items-center rounded-2xl bg-white text-5xl font-extrabold text-batik md:h-28 md:w-20 md:text-7xl">{c}</span>)}
            </div>
            <p className="mt-8 text-2xl font-bold" role="status"><span className="tabular-nums text-kunyit">{s.participantCount}</span> peserta sudah bergabung{s.online !== s.participantCount ? `, ${s.online} terhubung` : ""}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button variant="kunyit" size="lg" onClick={() => send({ t: "host.start" })} disabled={s.questionCount === 0}>Mulai sesi</Button>
              <Link to={`/app/aktivitas/${meta.activity.id}`} className="inline-flex items-center rounded-xl px-4 py-3.5 text-sm font-semibold text-white/80 hover:text-white">Kembali ke aktivitas</Link>
            </div>
          </div>
          <div className="rounded-3xl bg-white p-4 text-center text-ink">{qr && <img src={qr} alt={`Kode QR untuk bergabung ke sesi ${code}`} className="h-64 w-64 md:h-80 md:w-80" />}<p className="mt-1 text-sm font-semibold text-muted">Pindai untuk bergabung</p></div>
        </div>
      </div>
    );
  }

  const answeredPct = s.participantCount ? Math.round((s.answeredCount / s.participantCount) * 100) : 0;
  return (
    <>
    {present && q && s.status !== "ended" && <section className="fixed inset-0 z-[100] flex min-h-dvh flex-col overflow-y-auto bg-[#111735] p-5 text-white md:p-10" aria-label="Mode presentasi">
      <header className="flex items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-white/60">{s.experienceMode === "game" ? "Games & Challenge" : "FGD & Interactive M&E"}</p><p className="mt-1 text-sm font-semibold text-white/80">{meta.activity.title}</p></div><Button variant="secondary" onClick={() => setPresent(false)}>Keluar dari presentasi</Button></header>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><p className="text-sm font-bold text-[#f5d36b]">PERTANYAAN {s.qIndex + 1} / {s.questionCount}</p><div className="flex items-center gap-5"><span className="text-sm text-white/70">{s.participantCount} peserta bergabung</span><Countdown s={s} offset={offset} /></div></div>
        <motion.h1 key={q.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }} className="max-w-5xl text-4xl font-black leading-tight md:text-6xl">{q.prompt}</motion.h1>
        {q.media_url && <img src={q.media_url} alt="" className="mt-7 max-h-[34dvh] max-w-full rounded-3xl object-contain" />}
        <div className="mt-8 rounded-3xl border border-white/15 bg-white/10 p-5 md:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-lg font-bold">{s.answeredCount} / {s.participantCount} sudah menjawab</p><span className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold">{s.qState === "open" ? "Jawaban dibuka" : "Jawaban ditutup"}</span></div><div className="mt-3 h-3 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#f5d36b] transition-all" style={{ width: `${answeredPct}%` }} /></div>
          {s.experienceMode === "game" ? (s.leaderboard && s.leaderboard.length > 0 ? <div className="mt-5 text-left"><h2 className="mb-3 text-xl font-extrabold">Papan peringkat</h2><ol className="grid gap-2 sm:grid-cols-2">{s.leaderboard.slice(0,8).map((r) => <li key={r.rank} className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-[#111827]"><span className="grid h-9 w-9 place-items-center rounded-lg bg-[#f5d36b] font-extrabold">{r.rank}</span><strong className="min-w-0 flex-1 truncate">{r.name}</strong><span className="font-extrabold tabular-nums">{r.points} poin</span></li>)}</ol></div> : <p className="mt-5 text-white">Menunggu skor peserta...</p>) : q.type === "qna" ? <div className="mt-5 text-left"><QnaList items={s.qna ?? []} big /></div> : s.summary && <div className="mt-5 text-left"><ResultView q={q} s={s.summary} showKey={s.qState === "closed"} big /></div>}
        </div>
        {s.experienceMode === "game" && gam.enabled && gam.leaderboard && s.leaderboard && s.leaderboard.length > 0 && <div className="mt-6"><RaceBoard rows={s.leaderboard} /></div>}
      </div>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5"><span className="text-sm text-white/60">{s.experienceMode === "game" ? "Mode permainan berjalan otomatis" : "Mode fasilitasi - hasil ditampilkan tanpa kompetisi"}</span><div className="flex gap-2">
        {s.experienceMode === "fgd" && s.qState === "open" && <Button variant="danger" onClick={() => send({ t: "host.close" })}>Tutup jawaban</Button>}
        <Button variant="secondary" disabled={s.qIndex <= 0} onClick={() => send({ t: "host.goto", index: s.qIndex - 1 })}>Sebelumnya</Button>
        <Button variant="kunyit" onClick={() => s.experienceMode === "game" ? (s.qIndex < s.questionCount - 1 && send({ t: "host.goto", index: s.qIndex + 1 })) : (s.qState === "open" ? send({ t: "host.close" }) : send({ t: "host.open" }))}>{s.experienceMode === "game" ? "Lewati pertanyaan" : s.qState === "open" ? "Tutup pertanyaan" : "Buka pertanyaan"}</Button>
      </div></footer>
    </section>}
    <div className="grid min-h-dvh bg-paper lg:grid-cols-[280px_1fr]">
      <aside className="border-b border-line bg-white p-4 lg:border-b-0 lg:border-r">
        <div className="mb-3 flex items-center justify-between"><p className="text-sm font-bold text-muted">Kode <span className="font-mono text-base text-batik">{code}</span></p><span className={`text-xs font-semibold ${link === "online" ? "text-daun" : "text-sirih"}`} role="status">{link === "online" ? "Terhubung" : "Menyambung ulang…"}</span></div>
        <p className="mb-2 text-sm"><strong>{s.online}</strong> terhubung, {s.participantCount} bergabung</p>
        <div className="mb-3 rounded-xl border border-line bg-paper p-3"><p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted">Status peserta</p><p className="mb-2 text-xs">{s.answeredCount} sudah menjawab · {Math.max(0, s.participantCount - s.answeredCount)} belum menjawab</p><ul className="max-h-36 space-y-1 overflow-auto">{s.answeredParticipants.map((p) => <li key={p.name} className="flex items-center justify-between gap-2 text-xs"><span className="truncate font-semibold">{p.name}</span><span className="shrink-0 text-daun">✓ Menjawab</span></li>)}{s.answeredParticipants.length === 0 && <li className="text-xs text-muted">Belum ada jawaban masuk.</li>}</ul></div>
        <ol className="max-h-[40dvh] space-y-1 overflow-auto lg:max-h-[60dvh]">
          {s.outline.map((o, i) => (
            <li key={o.id}><button onClick={() => send({ t: "host.goto", index: i })} disabled={s.status === "ended"} className={`w-full rounded-xl px-3 py-2 text-left text-sm ${i === s.qIndex ? "bg-batik text-white" : "hover:bg-batik-soft"}`}><span className="font-bold">{i + 1}.</span> {o.prompt.slice(0, 60)}</button></li>
          ))}
        </ol>
        <div className="mt-4 space-y-2 border-t border-line pt-4">
          {s.status === "live" && <Button variant="danger" className="w-full" onClick={() => confirm("Akhiri sesi untuk semua peserta?") && send({ t: "host.end" })}>Akhiri sesi</Button>}
          <Button variant="kunyit" className="w-full" onClick={() => { setPresent(true); document.documentElement.requestFullscreen?.().catch(() => {}); }}>Mulai mode presentasi</Button>
          <Button variant="secondary" className="w-full" onClick={() => document.documentElement.requestFullscreen?.()}>Layar penuh dashboard</Button>
          <Link to={`/app/aktivitas/${meta.activity.id}/hasil?sesi=${id}`} className="block text-center text-sm font-semibold text-batik underline">Lihat hasil lengkap</Link>
        </div>
      </aside>

      <main className="flex flex-col gap-5 p-5 md:p-8">
        {s.status === "ended" ? (
          <div className="m-auto max-w-xl text-center"><h1 className="text-3xl font-extrabold">Sesi selesai</h1><p className="mt-2 text-muted">{s.participantCount} peserta bergabung. Seluruh jawaban sudah disimpan.</p><Link to={`/app/aktivitas/${meta.activity.id}/hasil?sesi=${id}`}><Button className="mt-5" size="lg">Lihat hasil dan ekspor</Button></Link></div>
        ) : !q ? <p>Tidak ada pertanyaan.</p> : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-4xl"><p className="text-sm font-bold text-batik">Pertanyaan {s.qIndex + 1} dari {s.questionCount}, {TYPE_INFO[q.type].label}</p><h1 className="mt-1 text-3xl font-extrabold leading-tight md:text-4xl">{q.prompt}</h1>{q.media_url && <img src={q.media_url} alt="" className="mt-4 max-h-60 rounded-2xl" />}</div>
              <Countdown s={s} offset={offset} />
            </div>
            <div className="rounded-2xl border border-line bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center gap-4">
                <p className="text-lg font-bold" role="status"><span className="tabular-nums text-batik">{s.answeredCount}</span> dari {s.participantCount} peserta menjawab ({answeredPct}%)</p>
                <div className="h-2.5 min-w-40 flex-1 overflow-hidden rounded-full bg-paper"><div className="h-full rounded-full bg-daun transition-[width] duration-300" style={{ width: `${answeredPct}%` }} /></div>
              </div>
              {q.type === "qna" ? <QnaList items={s.qna ?? []} big /> : s.summary && <ResultView q={q} s={s.summary} showKey={s.qState === "closed"} big />}
            </div>
            {s.experienceMode === "game" && gam.enabled && gam.leaderboard && s.leaderboard && s.leaderboard.length > 0 && (
              <div className="rounded-2xl border border-line bg-white p-5"><h2 className="mb-2 font-bold">Papan peringkat</h2><ol className="grid gap-1.5 sm:grid-cols-2">{s.leaderboard.map((r) => <li key={r.rank} className="flex items-center gap-3 rounded-xl bg-paper px-3.5 py-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-kunyit font-extrabold">{r.rank}</span><span className="flex-1 truncate font-semibold">{r.name}</span><span className="tabular-nums font-bold text-batik">{r.points}</span></li>)}</ol></div>
            )}
            {s.experienceMode === "game" && gam.enabled && gam.leaderboard && s.leaderboard && s.leaderboard.length > 0 && <RaceBoard rows={s.leaderboard} />}
            {s.experienceMode === "game" && s.experienceMode === "game" && gam.enabled && gam.leaderboard && s.teamBoard && s.teamBoard.length > 0 && <div className="rounded-2xl border border-line bg-white p-5"><TeamBoard rows={s.teamBoard} /></div>}
            {q.explanation && s.qState === "closed" && <p className="rounded-2xl bg-daun-soft p-4 text-daun"><strong>Penjelasan:</strong> {q.explanation}</p>}
            <div className="sticky bottom-3 mt-auto flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white/95 p-3 shadow-lg backdrop-blur">
              <Button variant="secondary" disabled={s.qIndex <= 0} onClick={() => send({ t: "host.goto", index: s.qIndex - 1 })}>Sebelumnya</Button>
              {s.qState !== "open" ? <Button variant="kunyit" size="lg" onClick={() => send({ t: "host.open" })}>{s.qState === "closed" ? "Buka lagi" : "Buka jawaban"}</Button> : <Button variant="danger" size="lg" onClick={() => send({ t: "host.close" })}>Tutup jawaban</Button>}
              <Button variant="secondary" disabled={s.qIndex >= s.questionCount - 1} onClick={() => send({ t: "host.goto", index: s.qIndex + 1 })}>Berikutnya</Button>
              <label className="ml-auto flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[#27379b]" checked={s.resultsVisible} onChange={(e) => send({ t: "host.reveal", visible: e.target.checked })} />Tampilkan hasil ke peserta</label>
            </div>
          </>
        )}
      </main>
    </div>
    </>
  );
}
