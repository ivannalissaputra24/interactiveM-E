import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { fmtDate, pct, STATUS } from "../lib/id";
import { Badge, Button, Card, Empty, ErrorNote, Loading } from "../components/ui";
import { useAuth } from "../auth";

export default function Dashboard() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState("");
  const { user } = useAuth(); const nav = useNavigate();
  useEffect(() => { api("/api/dashboard").then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <ErrorNote>{err}</ErrorNote>;
  if (!d) return <Loading />;
  const t = d.totals;
  const stats = [
    { label: "Aktivitas", value: t.activities, sub: `${t.sessions} sesi dijalankan` },
    { label: "Sesi", value: t.active_sessions, sub: `aktif, ${t.completed_sessions} selesai` },
    { label: "Peserta", value: t.participants, sub: `partisipasi ${pct(t.participation_rate)}` },
    { label: "Jawaban terkumpul", value: t.responses, sub: `rata-rata benar ${pct(t.avg_correct)}` },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Halo, {user?.name.split(" ")[0]}</h1><p className="text-sm text-muted">Ringkasan seluruh aktivitas {user?.role === "admin" ? "di platform" : "Anda"}.</p></div>
        <Button size="lg" onClick={() => nav("/app/aktivitas?baru=1")}>Buat aktivitas baru</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}><p className="text-sm font-semibold text-muted">{s.label}</p><p className="mt-1 text-4xl font-extrabold text-batik">{s.value}</p><p className="mt-1 text-xs text-muted">{s.sub}</p></Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <h2 className="mb-3 font-bold">Jawaban masuk, 14 hari terakhir</h2>
          {d.responsesByDay.length === 0 ? <p className="py-10 text-center text-sm text-muted">Belum ada jawaban. Jalankan sesi pertama Anda.</p> : (
            <div className="h-56"><ResponsiveContainer><BarChart data={d.responsesByDay}><CartesianGrid vertical={false} stroke="#dde0ee" /><XAxis dataKey="day" tickFormatter={(v) => v.slice(5)} tick={{ fontSize: 12 }} /><YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={32} /><Tooltip labelFormatter={(v) => v} formatter={(v) => [v, "Jawaban"]} /><Bar dataKey="n" fill="#27379b" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-bold">Sesi terbaru</h2>
          {d.recent.length === 0 ? <Empty title="Belum ada sesi">Buat aktivitas, tambahkan pertanyaan, lalu mulai sesi.</Empty> : (
            <ul className="divide-y divide-line">
              {d.recent.map((s: any) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0"><Link to={`/app/aktivitas/${s.activity_id}`} className="block truncate font-semibold hover:text-batik">{s.title}</Link><p className="truncate text-xs text-muted">{s.round_title}, {s.participants} peserta, kode {s.join_code}</p></div>
                  {s.status === "ended" ? <Badge className={STATUS.ended.cls}>{STATUS.ended.label}</Badge> : <Link className="shrink-0 text-sm font-bold text-batik underline" to={`/app/sesi/${s.id}`}>Lanjutkan</Link>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted">{d.recent[0] ? `Terakhir: ${fmtDate(d.recent[0].started_at)}` : ""}</p>
        </Card>
      </div>
    </div>
  );
}
