import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Card, Loading } from "../components/ui";

const types = [
  { key: "facilitation", path: "fasilitasi", number: "01", title: "Fasilitasi & pengumpulan data", description: "Kumpulkan masukan, pengalaman, dan data peserta melalui sesi interaktif terpandu atau pengisian mandiri.", icon: "◉", tone: "bg-daun-soft text-daun", action: "Buka ruang fasilitasi" },
  { key: "assessment", path: "pre-post", number: "02", title: "Pre-test & post-test", description: "Ukur perubahan pengetahuan peserta sebelum dan sesudah pelatihan, lalu bandingkan hasilnya.", icon: "↗", tone: "bg-kunyit-soft text-batik", action: "Buka evaluasi pelatihan" },
  { key: "game", path: "games", number: "03", title: "Games & kompetisi", description: "Bangun permainan interaktif dengan poin, tantangan, bonus, dan papan peringkat langsung.", icon: "✦", tone: "bg-lavender-soft text-lavender", action: "Buka games" },
];

export default function Activities() {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => { api("/api/activities").then((r) => { const c: Record<string, number> = { facilitation: 0, assessment: 0, game: 0 }; for (const a of r.activities ?? []) c[a.activity_type ?? "facilitation"] = (c[a.activity_type ?? "facilitation"] ?? 0) + 1; setCounts(c); }).catch(() => setCounts({ facilitation: 0, assessment: 0, game: 0 })); }, []);
  return <div className="space-y-6">
    <div><p className="text-xs font-extrabold uppercase tracking-[.18em] text-batik">Workspace / Aktivitas</p><h1 className="mt-1 text-3xl font-extrabold">Pilih jenis aktivitas</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Setiap aktivitas memiliki ruang kerja, alur sesi, dan hasil yang terpisah. Pilih sesuai tujuan kegiatan Anda.</p></div>
    <div className="grid gap-4 lg:grid-cols-3">
      {types.map((t) => <Link key={t.key} to={`/app/aktivitas/jenis/${t.path}`} className="group block rounded-2xl border border-line bg-white p-5 transition hover:-translate-y-1 hover:border-batik hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-batik">
        <div className="flex items-start justify-between"><span className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl font-black ${t.tone}`}>{t.icon}</span><span className="text-xs font-extrabold tracking-widest text-muted">{t.number}</span></div>
        <h2 className="mt-5 text-lg font-extrabold leading-snug">{t.title}</h2><p className="mt-2 min-h-20 text-sm leading-6 text-muted">{t.description}</p>
        <div className="mt-5 flex items-center justify-between border-t border-line pt-4"><span className="text-sm font-extrabold text-batik">{t.action} →</span><span className="rounded-full bg-paper px-3 py-1 text-xs font-bold text-ink">{counts ? counts[t.key] ?? 0 : "…"} aktivitas</span></div>
      </Link>)}
    </div>
    <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-extrabold">Semua aktivitas</h2><p className="mt-1 text-sm text-muted">Lihat seluruh aktivitas lintas kategori dalam satu daftar.</p></div><Link to="/app/aktivitas/jenis/fasilitasi" className="text-sm font-extrabold text-batik hover:underline">Kelola aktivitas →</Link></div></Card>
    {!counts && <Loading />}
  </div>;
}
