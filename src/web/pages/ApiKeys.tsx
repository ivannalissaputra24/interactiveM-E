import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { fmtDate } from "../lib/id";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading } from "../components/ui";

type Key = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null };

export default function ApiKeys() {
  const [list, setList] = useState<Key[] | null>(null); const [err, setErr] = useState(""); const [name, setName] = useState("");
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null); const [copied, setCopied] = useState(false);
  const load = () => api("/api/keys").then((r) => setList(r.keys)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const create = async (e: React.FormEvent) => { e.preventDefault(); setErr(""); try { const r = await api("/api/keys", { method: "POST", body: { name } }); setFresh({ name: r.name, key: r.key }); setCopied(false); setName(""); load(); } catch (x: any) { setErr(x.message); } };
  const revoke = async (k: Key) => { if (!confirm(`Cabut kunci "${k.name}"? Aplikasi yang memakainya akan berhenti bisa membaca data.`)) return; try { await api(`/api/keys/${k.id}`, { method: "DELETE" }); load(); } catch (x: any) { setErr(x.message); } };
  const origin = location.origin;
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-extrabold">Kunci API</h1><p className="text-sm text-muted">Untuk menarik data ke Excel, Power BI, atau skrip Anda sendiri. Kunci hanya bisa membaca, dengan hak akses yang sama seperti akun Anda.</p></div>
      <ErrorNote>{err}</ErrorNote>
      {fresh && (
        <Card className="border-2 border-kunyit bg-[#fff8e6]">
          <p className="font-bold">Kunci "{fresh.name}" dibuat. Salin sekarang, kunci ini tidak akan ditampilkan lagi.</p>
          <code className="mt-2 block break-all rounded-xl bg-white p-3 text-sm">{fresh.key}</code>
          <Button className="mt-2" size="sm" onClick={() => { navigator.clipboard?.writeText(fresh.key); setCopied(true); }}>{copied ? "Tersalin" : "Salin kunci"}</Button>
        </Card>
      )}
      <Card>
        <form onSubmit={create} className="flex flex-wrap items-end gap-3"><div className="min-w-[14rem] flex-1"><Field label="Nama kunci"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Laporan Power BI" /></Field></div><Button>Buat kunci</Button></form>
      </Card>
      <Card>
        <h2 className="mb-2 font-bold">Kunci aktif</h2>
        {!list ? <Loading /> : list.length === 0 ? <Empty title="Belum ada kunci">Buat kunci pertama di atas.</Empty> : (
          <ul className="divide-y divide-line">{list.map((k) => <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><div><p className="font-semibold">{k.name}</p><p className="text-xs text-muted">{k.prefix}… dibuat {fmtDate(k.created_at)}{k.last_used_at ? `, terakhir dipakai ${fmtDate(k.last_used_at)}` : ", belum pernah dipakai"}</p></div><Button variant="ghost" size="sm" onClick={() => revoke(k)}>Cabut</Button></li>)}</ul>
        )}
      </Card>
      <Card>
        <h2 className="mb-2 font-bold">Cara memakai</h2>
        <pre className="overflow-x-auto rounded-xl bg-ink p-3 text-xs text-white">{`curl -H "Authorization: Bearer <kunci>" ${origin}/api/v1/activities\ncurl -H "Authorization: Bearer <kunci>" ${origin}/api/v1/activities/<id>/dataset\ncurl -H "Authorization: Bearer <kunci>" "${origin}/api/v1/activities/<id>/responses?limit=1000&after=<kursor>"`}</pre>
        <p className="mt-2 text-xs text-muted">Hanya metode GET. Nama peserta dan data demografi ada di dataset, perlakukan sesuai kebijakan privasi Anda.</p>
      </Card>
    </div>
  );
}
