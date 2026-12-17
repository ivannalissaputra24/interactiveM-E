import { setLang, t, useLang } from "../lib/i18n";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api";
import { useNow, useRoom, wsBase } from "../lib/hooks";
import { Button, ErrorNote, Field, Input, Select } from "../components/ui";
import { AnswerInput } from "../questions/AnswerInput";
import { QnaList } from "../questions/QnaList";
import { ResultView } from "../questions/ResultView";
import type { RoomState } from "../../shared/messages";
import type { Answer, Question } from "../../shared/questions";

interface Creds { pid: string; ptoken: string; name: string }
const key = (code: string) => `peserta:${code}`;

/** Entry screen: type the session code. */
export function EnterCode() {
  useLang();
  const [code, setCode] = useState(""); const nav = useNavigate();
  return (
    <div className="kawung grid min-h-dvh place-items-center p-6">
      <form onSubmit={(e) => { e.preventDefault(); nav(`/gabung/${code.trim().toUpperCase()}`); }} className="w-full max-w-sm rounded-3xl bg-white p-6">
        <LangSwitch />
        <h1 className="text-2xl font-extrabold">{t("Gabung ke sesi")}</h1>
        <p className="mb-4 mt-1 text-sm text-muted">{t("Masukkan kode yang tampil di layar fasilitator.")}</p>
        <Input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="KODE" aria-label={t("Kode sesi")} autoCapitalize="characters" autoComplete="off" className="!py-4 text-center font-mono !text-3xl font-extrabold tracking-[0.3em]" />
        <Button size="lg" className="mt-4 w-full" disabled={code.trim().length < 4}>{t("Lanjut")}</Button>
      </form>
    </div>
  );
}

export default function Play() {
  const { code = "" } = useParams(); const C = code.toUpperCase();
  const [info, setInfo] = useState<any>(null); const [err, setErr] = useState("");
  const [creds, setCreds] = useState<Creds | null>(() => { try { return JSON.parse(localStorage.getItem(key(C)) ?? "null"); } catch { return null; } });
  useEffect(() => { api(`/api/join/${C}`).then(setInfo).catch((e) => setErr(t(e.message))); }, [C]);

  if (err) return <Shell><ErrorNote>{err}</ErrorNote><a href="/gabung" className="mt-4 block text-center font-semibold text-batik underline">{t("Coba kode lain")}</a></Shell>;
  if (!info) return <Shell><p role="status" className="text-center text-muted">{t("Memuat…")}</p></Shell>;
  if (!creds) return <JoinForm code={C} info={info} onDone={(c) => { localStorage.setItem(key(C), JSON.stringify(c)); setCreds(c); }} />;
  return <Room code={C} creds={creds} onDenied={() => { localStorage.removeItem(key(C)); setCreds(null); }} />;
}

/** Participant language toggle (Indonesian is the default). */
function LangSwitch() {
  const lang = useLang();
  return (
    <div className="flex justify-end gap-1 text-xs font-bold" role="group" aria-label="Bahasa / Language">
      {(["id", "en"] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} className={`rounded-lg px-2 py-1 ${lang === l ? "bg-batik text-white" : "text-muted"}`}>{l.toUpperCase()}</button>)}
    </div>
  );
}

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="kawung grid min-h-dvh place-items-center p-4"><div className="w-full max-w-md rounded-3xl bg-white p-6"><LangSwitch />{children}</div></div>
);

function JoinForm({ code, info, onDone }: { code: string; info: any; onDone: (c: Creds) => void }) {
  useLang();
  const [nickname, setNick] = useState(""); const [fullName, setFull] = useState("");
  const [team, setTeam] = useState(""); const [attrs, setAttrs] = useState<Record<string, string>>({}); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const prev = localStorage.getItem(`ptoken:${info.activityId}`) ?? undefined;
      const r = await api(`/api/join/${code}`, { body: { nickname, fullName: fullName || nickname, attributes: attrs, ptoken: prev, team: team || undefined } });
      localStorage.setItem(`ptoken:${info.activityId}`, r.ptoken);
      onDone({ pid: r.participantId, ptoken: r.ptoken, name: r.name });
    } catch (x: any) { setErr(t(x.message)); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <form onSubmit={submit} className="space-y-4">
        <div><p className="text-sm font-bold text-batik">Sesi {code}</p><h1 className="text-2xl font-extrabold">{info.title}</h1>{info.description && <p className="mt-1 text-sm text-muted">{info.description}</p>}</div>
        {info.status === "ended" && <ErrorNote>{t("Sesi ini sudah berakhir.")}</ErrorNote>}
        {info.identityMode === "nickname" && <Field label={t("Nama panggilan")} hint={t("Nama ini tampil di layar fasilitator.")}><Input required autoFocus maxLength={40} value={nickname} onChange={(e) => setNick(e.target.value)} /></Field>}
        {info.identityMode === "named" && <Field label={t("Nama lengkap")}><Input required autoFocus maxLength={120} value={fullName} onChange={(e) => setFull(e.target.value)} autoComplete="name" /></Field>}
        {info.identityMode === "anonymous" && <p className="rounded-xl bg-batik-soft p-3 text-sm">{t("Sesi ini anonim. Anda tidak perlu memasukkan nama.")}</p>}
        {info.teams?.length > 0 && <Field label={t("Tim *")}><Select required value={team} onChange={(e) => setTeam(e.target.value)}><option value="">{t("Pilih tim")}</option>{info.teams.map((t: string) => <option key={t}>{t}</option>)}</Select></Field>}
        {info.demographics.length > 0 && <p className="text-sm text-muted">Data berikut membantu fasilitator menganalisis hasil.{info.demographics.some((d: any) => !d.required) ? " Kolom tanpa tanda bintang boleh dikosongkan." : ""}</p>}
        {info.demographics.map((d: any) => (
          <Field key={d.id} label={`${d.label}${d.required ? " *" : ""}`}>
            {d.kind === "select" ? <Select required={d.required} value={attrs[d.id] ?? ""} onChange={(e) => setAttrs({ ...attrs, [d.id]: e.target.value })}><option value="">{d.required ? t("Pilih") : t("Lewati")}</option>{d.options.map((o: string) => <option key={o}>{o}</option>)}</Select>
              : <Input required={d.required} type={d.kind === "number" ? "number" : "text"} value={attrs[d.id] ?? ""} onChange={(e) => setAttrs({ ...attrs, [d.id]: e.target.value })} />}
          </Field>
        ))}
        <ErrorNote>{err}</ErrorNote>
        <Button size="lg" className="w-full" disabled={busy || info.status === "ended"}>{busy ? t("Bergabung…") : t("Bergabung")}</Button>
      </form>
    </Shell>
  );
}

function Countdown({ s, offset }: { s: RoomState; offset: number }) {
  useLang();
  const now = useNow(250);
  if (s.qState !== "open" || !s.closesAt) return null;
  const total = s.question?.time_limit_s ?? 1; const left = Math.max(0, (s.closesAt - (now + offset)) / 1000);
  return (
    <div className="mb-3" aria-label={t("Sisa waktu {n} detik", { n: Math.ceil(left) })} role="timer">
      <div className="h-2 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${left < 6 ? "bg-sirih" : "bg-batik"}`} style={{ width: `${(left / total) * 100}%`, transition: "width 250ms linear" }} /></div>
      <p className="mt-1 text-right text-sm font-bold tabular-nums">{t("{n} detik", { n: Math.ceil(left) })}</p>
    </div>
  );
}

function Room({ code, creds, onDenied }: { code: string; creds: Creds; onDenied: () => void }) {
  useLang();
  const url = `${wsBase()}/api/ws/${code}?role=participant&pid=${creds.pid}&token=${creds.ptoken}`;
  const { state: s, link, ended, sock, pending } = useRoom(url, `outbox:${code}:${creds.pid}`);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [more, setMore] = useState(false);
  // If the server never accepts us (participant unknown), offer to rejoin.
  const [stuck, setStuck] = useState(false);
  useEffect(() => { if (s) return; const t = setTimeout(() => setStuck(true), 6000); return () => clearTimeout(t); }, [s]);
  useEffect(() => { setErr(""); setMore(false); }, [s?.qIndex, s?.qState]);

  // Q&A: other phones' questions and votes arrive by polling, which keeps message volume low on the free plan.
  const qnaOpen = s?.question?.type === "qna" && s.qState === "open";
  useEffect(() => { if (!qnaOpen) return; const t = setInterval(() => sock.current?.send({ t: "ping" }), 4000); return () => clearInterval(t); }, [qnaOpen]);

  if (!s) return <Shell>{stuck ? <><p className="mb-3 text-sm">{t("Tidak dapat masuk ke sesi. Mungkin sesi sudah berakhir atau data Anda perlu diperbarui.")}</p><Button className="w-full" onClick={onDenied}>{t("Gabung ulang")}</Button></> : <p role="status" className="text-center text-muted">{t("Menyambung…")}</p>}</Shell>;

  const q = s.question; const me = s.me!; const g = s.settings.gamification; const isGame = s.experienceMode === "game"; const offset = sock.current?.offset ?? 0;
  const submit = async (a: Answer) => {
    setBusy(true); setErr("");
    const r = await sock.current!.answer(q!.id, a);
    setBusy(false); setMore(false);
    if (!r.ok) setErr(t(r.error ?? "Jawaban gagal dikirim."));
  };

  const header = (
    <div className="mb-4 flex items-center justify-between text-sm">
      <span className="font-bold">{me.name}</span>
      <span className="flex items-center gap-3">
        {pending > 0 && <span className="rounded-full bg-kunyit-soft px-2.5 py-1 text-xs font-bold" role="status">{t("{n} jawaban menunggu dikirim", { n: pending })}</span>}
        {isGame && g.enabled && <span className="rounded-full bg-kunyit-soft px-3 py-1 font-bold tabular-nums">{t("{n} poin", { n: me.points })}</span>}
        <LangSwitch />
        <span className={link === "online" ? "text-daun" : "font-bold text-sirih"} role="status">{link === "online" ? t("Terhubung") : t("Menyambung ulang…")}</span>
      </span>
    </div>
  );

  if (s.mode === "survey" && s.status !== "ended" && !ended && s.survey) {
    return (
      <div className="mx-auto min-h-dvh max-w-md p-4">
        <div className="mb-4 flex items-center justify-between text-sm"><span className="font-bold">{me.name}</span><span className="flex items-center gap-3">{pending > 0 && <span className="rounded-full bg-kunyit-soft px-2.5 py-1 text-xs font-bold" role="status">{t("{n} jawaban menunggu dikirim", { n: pending })}</span>}<LangSwitch /><span className={link === "online" ? "text-daun" : "font-bold text-sirih"} role="status">{link === "online" ? t("Terhubung") : t("Menyambung ulang…")}</span></span></div>
        <SurveyRoom questions={s.survey.questions} answered={s.survey.answered} seed={creds.pid} send={(qid, a) => sock.current!.answer(qid, a)} offline={link !== "online"} />
      </div>
    );
  }

  let body: React.ReactNode;
  if (ended || s.status === "ended") {
    body = <div className="py-10 text-center"><h1 className="text-3xl font-extrabold">{t("Terima kasih!")}</h1><p className="mt-2 text-muted">{t("Sesi telah selesai dan jawaban Anda sudah tersimpan.")}</p>{isGame && g.enabled && me.rank && <p className="mt-5 text-xl font-bold">{t("Peringkat akhir Anda:")} <span className="text-batik">{me.rank}</span> dengan {me.points} poin</p>}{isGame && g.enabled && s.leaderboard && <Board rows={s.leaderboard} />}</div>;
  } else if (s.status === "lobby") {
    body = <div className="py-14 text-center"><h1 className="text-2xl font-extrabold">{t("Anda sudah masuk")}</h1><p className="mt-2 text-muted">{t("Tunggu fasilitator memulai sesi. Layar ini akan berganti otomatis.")}</p></div>;
  } else if (!q || s.qState === "idle") {
    body = <div className="py-14 text-center"><h1 className="text-2xl font-extrabold">{t("Bersiap")}</h1><p className="mt-2 text-muted">{t("Pertanyaan berikutnya akan segera muncul.")}</p></div>;
  } else if (s.qState === "open") {
    const done = me.answered >= q.max_responses;
    body = (
      <div>
        <Countdown s={s} offset={offset} />
        <h1 className="mb-4 text-2xl font-extrabold leading-snug">{q.prompt}</h1>
        {q.media_url && q.type !== "pin" && <img src={q.media_url} alt="" className="mb-4 max-h-56 w-full rounded-2xl object-contain" />}
        {me.answered > 0 && !more ? (
          <div className="rounded-2xl bg-daun-soft p-5 text-center"><p className="text-lg font-bold text-daun">{t("Jawaban terkirim")}</p><p className="mt-1 text-sm">{t("Menunggu pertanyaan berikutnya.")}</p>{!done && <Button variant="secondary" className="mt-3" onClick={() => setMore(true)}>{t("Tambah jawaban lain")} ({me.answered}/{q.max_responses})</Button>}</div>
        ) : <AnswerInput key={`${q.id}-${me.answered}`} q={q} seed={creds.pid} busy={busy} onSubmit={submit} />}
        {q.type === "qna" && <div className="mt-6"><h2 className="mb-2 font-bold">{t("Pertanyaan dari peserta")}</h2><QnaList items={s.qna ?? []} onVote={(id) => sock.current?.send({ t: "vote", responseId: id })} /></div>}
        {busy && link !== "online" && <p className="mt-3 text-sm text-muted">{t("Koneksi terputus. Jawaban akan dikirim otomatis saat tersambung kembali.")}</p>}
        <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>
      </div>
    );
  } else {
    const r = me.result;
    body = (
      <div>
        <h1 className="mb-3 text-xl font-extrabold leading-snug">{q.prompt}</h1>
        <AnimatePresence>
          {r && r.correct !== null && (
            <motion.div initial={g.enabled ? { scale: 0.85, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} className={`mb-4 rounded-2xl p-5 text-center ${r.correct ? "bg-daun-soft text-daun" : "bg-sirih-soft text-sirih"}`}>
              <p className="text-2xl font-extrabold">{r.correct ? t("Benar") : t("Belum tepat")}</p>
              {isGame && g.enabled && r.points > 0 && <p className="mt-1 font-bold">{t("+{n} poin", { n: r.points })}{me.streak > 1 && g.streaks ? `, ${t("{n} benar berturut-turut", { n: me.streak })}` : ""}</p>}
              {r.explanation && <p className="mt-2 text-sm text-ink">{r.explanation}</p>}
            </motion.div>
          )}
        </AnimatePresence>
        {me.answered === 0 && <p className="mb-4 rounded-2xl bg-paper p-4 text-center text-muted">{t("Anda tidak menjawab pertanyaan ini.")}</p>}
        {s.summary && <div className="mb-4 rounded-2xl border border-line p-3"><ResultView q={q} s={s.summary} /></div>}
        {isGame && g.enabled && s.teamBoard && s.teamBoard.length > 0 && <TeamBoard rows={s.teamBoard} />}
        {isGame && g.enabled && s.leaderboard && s.leaderboard.length > 0 && <><Board rows={s.leaderboard} />{me.rank && <p className="mt-2 text-center text-sm">{t("Peringkat Anda:")} <strong>{me.rank}</strong></p>}</>}
        <p className="mt-4 text-center text-sm text-muted">{t("Menunggu pertanyaan berikutnya…")}</p>
      </div>
    );
  }
  return <div className="mx-auto min-h-dvh max-w-md p-4">{header}{body}</div>;
}

/** Self-paced survey: one question at a time, resumable (answered questions are remembered by the server). */
function SurveyRoom({ questions, answered, seed, send, offline }: { questions: Question[]; answered: Record<string, number>; seed: string; send: (qid: string, a: Answer) => Promise<{ ok: boolean; error?: string }>; offline: boolean }) {
  const firstOpen = questions.findIndex((x) => !answered[x.id]);
  const [idx, setIdx] = useState(firstOpen === -1 ? questions.length : firstOpen);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const doneCount = questions.filter((x) => answered[x.id]).length;
  if (idx >= questions.length) {
    const missing = questions.findIndex((x) => x.required && !answered[x.id]);
    return (
      <div className="py-10 text-center">
        <h1 className="text-3xl font-extrabold">{missing === -1 ? t("Terima kasih!") : t("Hampir selesai")}</h1>
        <p className="mt-2 text-muted">{missing === -1 ? t("Anda menjawab {n} dari {total} pertanyaan. Jawaban Anda sudah tersimpan.", { n: doneCount, total: questions.length }) : t("Masih ada pertanyaan wajib yang belum dijawab.")}</p>
        {missing !== -1 && <Button className="mt-4" onClick={() => setIdx(missing)}>{t("Lanjutkan menjawab")}</Button>}
        <Button variant="secondary" className="mt-3" onClick={() => setIdx(0)}>{t("Lihat pertanyaan dari awal")}</Button>
      </div>
    );
  }
  const q = questions[idx]; const has = !!answered[q.id];
  const submit = async (a: Answer) => { setBusy(true); setErr(""); const r = await send(q.id, a); setBusy(false); if (!r.ok) setErr(t(r.error ?? "Jawaban gagal dikirim.")); else setIdx(idx + 1); };
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-semibold text-muted"><span>{t("Pertanyaan {n} dari {total}", { n: idx + 1, total: questions.length })}</span><span>{t("{n} terjawab", { n: doneCount })}</span></div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={doneCount} aria-valuemax={questions.length} aria-label={t("Kemajuan survei")}><div className="h-full bg-batik transition-all" style={{ width: `${(doneCount / questions.length) * 100}%` }} /></div>
      <h1 className="mb-4 text-2xl font-extrabold leading-snug">{q.prompt}{q.required && <span className="text-sirih" aria-label="wajib"> *</span>}</h1>
      {q.media_url && q.type !== "pin" && <img src={q.media_url} alt="" className="mb-4 max-h-56 w-full rounded-2xl object-contain" />}
      {has && q.max_responses <= answered[q.id] ? <div className="rounded-2xl bg-daun-soft p-5 text-center font-bold text-daun">{t("Sudah dijawab")}</div> : <AnswerInput key={`${q.id}-${answered[q.id] ?? 0}`} q={q} seed={seed} busy={busy} onSubmit={submit} />}
      {busy && offline && <p className="mt-3 text-sm text-muted">{t("Koneksi terputus. Jawaban akan dikirim otomatis saat tersambung kembali.")}</p>}
      <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>
      <div className="mt-4 flex justify-between">
        <Button variant="ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>{t("Sebelumnya")}</Button>
        {(has || !q.required) && <Button variant="secondary" onClick={() => setIdx(idx + 1)}>{has ? t("Berikutnya") : t("Lewati")}</Button>}
      </div>
    </div>
  );
}

function Board({ rows }: { rows: { rank: number; name: string; points: number; me?: boolean }[] }) {
  useLang();
  return (
    <ol className="mt-4 space-y-1.5" aria-label={t("Papan peringkat")}>
      {rows.map((r) => <li key={r.rank} className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 ${r.me ? "bg-batik text-white" : "bg-paper"}`}><span className="w-6 font-extrabold">{r.rank}</span><span className="flex-1 truncate font-semibold">{r.name}</span><span className="tabular-nums font-bold">{r.points}</span></li>)}
    </ol>
  );
}

export function TeamBoard({ rows }: { rows: { rank: number; name: string; avg: number; total: number; members: number; mine?: boolean }[] }) {
  useLang();
  return (
    <div className="mt-4">
      <h2 className="mb-1.5 text-sm font-bold">{t("Peringkat tim")}</h2>
      <ol className="space-y-1.5" aria-label={t("Peringkat tim")}>
        {rows.map((r) => <li key={r.rank} className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 ${r.mine ? "bg-batik text-white" : "bg-paper"}`}><span className="w-6 font-extrabold">{r.rank}</span><span className="flex-1 truncate font-semibold">{r.name} <span className="text-xs font-normal opacity-70">{r.members} anggota</span></span><span className="tabular-nums font-bold" title={`Total ${r.total}`}>{r.avg}</span></li>)}
      </ol>
      <p className="mt-1 text-xs opacity-70">{t("Rata-rata poin per anggota.")}</p>
    </div>
  );
}
