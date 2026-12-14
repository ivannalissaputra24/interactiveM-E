import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../auth";
import { Button, ErrorNote, Field, Input, Loading } from "../components/ui";

export default function Login() {
  const { user, needsSetup, loading, refresh } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  if (loading) return <Loading />;
  if (user) return <Navigate to="/app" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await api(needsSetup ? "/api/auth/setup" : "/api/auth/login", { body: f });
      await refresh(); nav("/app");
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh md:grid-cols-[1.1fr_1fr]">
      <div className="kawung hidden flex-col justify-between p-12 text-white md:flex">
        <p className="text-xl font-extrabold tracking-tight">Interaktif M&amp;E</p>
        <div>
          <h1 className="max-w-md text-4xl font-extrabold leading-tight">Lokakarya yang hidup, data yang bisa dipercaya.</h1>
          <p className="mt-4 max-w-md text-white/80">Peserta menjawab dari ponsel, hasil muncul langsung di layar, dan setiap jawaban tersimpan rapi untuk analisis.</p>
        </div>
        <p className="text-sm text-white/60">Untuk pelatihan, konsultasi masyarakat, dan monitoring program.</p>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div>
            <h2 className="text-2xl font-extrabold">{needsSetup ? "Buat akun administrator" : "Masuk"}</h2>
            <p className="mt-1 text-sm text-muted">{needsSetup ? "Akun pertama ini akan menjadi administrator platform." : "Masuk sebagai fasilitator atau administrator."}</p>
          </div>
          {needsSetup && <Field label="Nama lengkap"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>}
          <Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
          <Field label="Kata sandi" hint={needsSetup ? "Minimal 8 karakter." : undefined}>
            <Input type="password" required minLength={needsSetup ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={needsSetup ? "new-password" : "current-password"} />
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <Button className="w-full" size="lg" disabled={busy}>{busy ? "Memproses…" : needsSetup ? "Buat akun" : "Masuk"}</Button>
          <p className="text-center text-sm text-muted">Peserta tidak perlu akun. <a className="font-semibold text-batik underline" href="/gabung">Gabung dengan kode sesi</a></p>
        </form>
      </div>
    </div>
  );
}
