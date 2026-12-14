import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { fmtDate } from "../lib/id";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, Modal, Select } from "../components/ui";
import { useAuth } from "../auth";

export default function Users() {
  const { user: me } = useAuth();
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState(""); const [add, setAdd] = useState(false); const [reset, setReset] = useState<any>(null);
  const load = () => api("/api/users").then((r) => setList(r.users)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const patch = async (id: string, body: any) => { setErr(""); try { await api(`/api/users/${id}`, { method: "PATCH", body }); await load(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold">Pengguna</h1><Button onClick={() => setAdd(true)}>Tambah pengguna</Button></div>
      <ErrorNote>{err}</ErrorNote>
      {!list ? <Loading /> : <div className="overflow-x-auto rounded-2xl border border-line bg-white"><table className="w-full text-sm"><thead className="bg-paper text-left text-muted"><tr><th className="p-3">Nama</th><th>Email</th><th>Peran</th><th>Aktivitas</th><th>Status</th><th /></tr></thead><tbody>
        {list.map((u) => <tr key={u.id} className="border-t border-line"><td className="p-3 font-semibold">{u.name}</td><td>{u.email}</td>
          <td><Select className="!w-auto !py-1.5" value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u.id, { role: e.target.value })} aria-label={`Peran ${u.name}`}><option value="facilitator">Fasilitator</option><option value="admin">Administrator</option></Select></td>
          <td>{u.activities}</td><td>{u.disabled_at ? <Badge className="bg-sirih-soft text-sirih">Nonaktif sejak {fmtDate(u.disabled_at)}</Badge> : <Badge className="bg-daun-soft text-daun">Aktif</Badge>}</td>
          <td className="space-x-1 p-3 text-right"><Button size="sm" variant="ghost" onClick={() => setReset(u)}>Atur ulang sandi</Button>{u.id !== me?.id && <Button size="sm" variant={u.disabled_at ? "secondary" : "danger"} onClick={() => patch(u.id, { disabled: !u.disabled_at })}>{u.disabled_at ? "Aktifkan" : "Nonaktifkan"}</Button>}</td></tr>)}
      </tbody></table></div>}
      {add && <AddUser onClose={() => setAdd(false)} onDone={() => { setAdd(false); load(); }} />}
      {reset && <Reset u={reset} onClose={() => setReset(null)} onDone={() => setReset(null)} />}
    </div>
  );
}
function AddUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: "", email: "", password: "", role: "facilitator" }); const [err, setErr] = useState("");
  return <Modal title="Tambah pengguna" onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await api("/api/users", { body: f }); onDone(); } catch (x: any) { setErr(x.message); } }}>
    <Field label="Nama"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
    <Field label="Kata sandi sementara" hint="Minimal 8 karakter. Sampaikan kepada pengguna secara langsung."><Input required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
    <Field label="Peran"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="facilitator">Fasilitator</option><option value="admin">Administrator</option></Select></Field>
    <ErrorNote>{err}</ErrorNote><Button className="w-full">Tambah</Button></form></Modal>;
}
function Reset({ u, onClose, onDone }: { u: any; onClose: () => void; onDone: () => void }) {
  const [p, setP] = useState(""); const [err, setErr] = useState("");
  return <Modal title={`Atur ulang sandi ${u.name}`} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await api(`/api/users/${u.id}`, { method: "PATCH", body: { password: p } }); onDone(); } catch (x: any) { setErr(x.message); } }}>
    <Field label="Kata sandi baru" hint="Pengguna akan keluar dari semua perangkat."><Input required minLength={8} value={p} onChange={(e) => setP(e.target.value)} /></Field><ErrorNote>{err}</ErrorNote><Button className="w-full">Simpan</Button></form></Modal>;
}
void Card;
