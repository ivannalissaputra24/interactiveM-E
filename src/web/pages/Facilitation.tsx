import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Field, Input, Textarea } from "../components/ui";

type ToolTab = "games" | "discussion";
const icebreakers = [
  "Jika hutan desa bisa bercerita, apa yang paling ingin ia sampaikan kepada kita?",
  "Sebutkan satu hal kecil dari alam sekitar yang membuat Anda bersyukur.",
  "Kalau kelompok kita punya satu kekuatan super untuk menjaga lingkungan, apa itu?",
  "Ceritakan pengalaman paling berkesan saat bekerja bersama warga.",
  "Apa satu perubahan baik di desa yang ingin Anda lihat lima tahun lagi?",
  "Pilih satu kata yang menggambarkan kondisi hutan atau kebun kita hari ini. Mengapa?",
];
const prompts = [
  { title: "Apa yang sudah berjalan baik?", desc: "Mulai dari praktik baik dan capaian yang patut dipertahankan." },
  { title: "Apa yang masih menjadi tantangan?", desc: "Identifikasi hambatan tanpa menyalahkan individu atau kelompok." },
  { title: "Siapa yang paling terdampak?", desc: "Dengarkan pengalaman perempuan, pemuda, lansia, dan kelompok rentan." },
  { title: "Apa yang perlu kita ubah?", desc: "Ubah temuan menjadi pilihan tindakan yang realistis." },
  { title: "Bukti apa yang kita miliki?", desc: "Pisahkan pengalaman, dugaan, dan bukti yang bisa diperiksa." },
  { title: "Apa langkah 30 hari ke depan?", desc: "Tentukan tindakan kecil, penanggung jawab, dan waktu tindak lanjut." },
];
const initialActions = [{ issue: "", action: "", owner: "", deadline: "", evidence: "" }];

function Glyph({ name }: { name: string }) {
  const paths: Record<string, string> = {
    spark: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z M19 16l1 2.5 2 1-2 1-1 2.5-1-2.5-2-1 2-1 1-2.5z",
    dice: "M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z M8 8h.01 M16 8h.01 M12 12h.01 M8 16h.01 M16 16h.01",
    users: "M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M10 11a4 4 0 100-8 4 4 0 000 8z M20 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75",
    clock: "M12 22a10 10 0 110-20 10 10 0 010 20z M12 6v6l4 2",
    chat: "M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8v.5z",
    target: "M12 22a10 10 0 110-20 10 10 0 010 20z M12 17a5 5 0 110-10 5 5 0 010 10z M12 12h.01",
    list: "M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01",
  };
  return <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] ?? paths.spark} /></svg>;
}

function downloadCsv(rows: string[][], filename: string) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}

export default function Facilitation() {
  const [tab, setTab] = useState<ToolTab>("games");
  const [ice, setIce] = useState(0); const [drawn, setDrawn] = useState(false);
  const [names, setNames] = useState("Kelompok 1\nKelompok 2\nKelompok 3\nKelompok 4");
  const [picked, setPicked] = useState("");
  const [seconds, setSeconds] = useState(120); const [remaining, setRemaining] = useState(120); const [running, setRunning] = useState(false);
  const [mood, setMood] = useState<Record<string, number>>({ "😊 Berjalan baik": 0, "😐 Perlu perhatian": 0, "🙁 Butuh dukungan": 0 });
  const [selectedPrompt, setSelectedPrompt] = useState(0);
  const [actions, setActions] = useState(initialActions);
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState(["Perlindungan hutan", "Penguatan kelompok", "Penghidupan warga", "Pemantauan biodiversitas"]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setRemaining((v) => { if (v <= 1) { setRunning(false); return 0; } return v - 1; }), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("mne-facilitation-draft");
      if (raw) { const d = JSON.parse(raw); if (Array.isArray(d.actions)) setActions(d.actions); if (typeof d.notes === "string") setNotes(d.notes); if (Array.isArray(d.priority)) setPriority(d.priority); }
    } catch { /* Ignore an invalid local draft. */ }
  }, []);
  const participants = useMemo(() => names.split(/\n|,/).map((x) => x.trim()).filter(Boolean), [names]);
  const totalMood = Object.keys(mood).reduce((a, key) => a + (mood[key] ?? 0), 0);
  const fmt = (n: number) => `${Math.floor(n / 60).toString().padStart(2, "0")}:${(n % 60).toString().padStart(2, "0")}`;
  const pickRandom = () => { if (!participants.length) return; setPicked(participants[Math.floor(Math.random() * participants.length)]); };
  const updateAction = (i: number, key: string, value: string) => setActions((a) => a.map((x, j) => j === i ? { ...x, [key]: value } : x));
  const saveDraft = () => { localStorage.setItem("mne-facilitation-draft", JSON.stringify({ actions, notes, priority })); setSaved(true); };

  return <div className="space-y-6">
    <div className="fac-hero">
      <div className="relative z-10 max-w-2xl">
        <p className="fac-eyebrow">RUANG FASILITASI • PELATIHAN & M&E</p>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight md:text-4xl">Buat pertemuan lebih hidup.</h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-[#F6F1E8]/85">Aktivitas ringan untuk mencairkan suasana, dan alat bantu untuk mengubah percakapan menjadi pembelajaran serta rencana tindak lanjut.</p>
      </div>
      <div className="fac-hero-art"><span>✦</span><span>🌱</span><span>✧</span></div>
    </div>

    <div className="fac-tabs" role="tablist" aria-label="Jenis aktivitas fasilitasi">
      <button role="tab" aria-selected={tab === "games"} className={tab === "games" ? "is-active" : ""} onClick={() => setTab("games")}><Glyph name="dice"/>Games & icebreaker</button>
      <button role="tab" aria-selected={tab === "discussion"} className={tab === "discussion" ? "is-active" : ""} onClick={() => setTab("discussion")}><Glyph name="chat"/>Alat diskusi M&E</button>
    </div>

    {tab === "games" ? <div className="space-y-5">
      <div><h2 className="text-xl font-extrabold">Games — belajar sambil bermain</h2><p className="mt-1 text-sm text-muted">Gunakan sebagai pembuka, jeda energi, atau penguat materi. Tidak memengaruhi data evaluasi formal.</p></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="fac-card space-y-4">
          <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="spark"/></div><div><h3 className="text-lg font-extrabold">Kartu pemantik cerita</h3><p className="text-xs text-muted">Icebreaker • 3–7 menit</p></div></div>
          <div className="fac-prompt"><span className="text-xs font-extrabold uppercase tracking-wider text-[#B08D57]">Kartu {ice + 1} dari {icebreakers.length}</span><p className="mt-3 text-xl font-bold leading-relaxed">{icebreakers[ice]}</p></div>
          <div className="flex flex-wrap gap-2"><Button variant="kunyit" onClick={() => { setIce((v) => (v + 1) % icebreakers.length); setDrawn(true); }}>{drawn ? "Ambil kartu lain" : "Ambil kartu"} ✨</Button><Button variant="secondary" onClick={() => setIce(Math.floor(Math.random() * icebreakers.length))}>Acak kartu</Button></div>
          <p className="text-xs text-muted">Tips: minta peserta menjawab bergiliran, atau diskusikan berpasangan selama satu menit.</p>
        </Card>
        <Card className="fac-card space-y-4">
          <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="users"/></div><div><h3 className="text-lg font-extrabold">Siapa berikutnya?</h3><p className="text-xs text-muted">Pengacak giliran • 1–3 menit</p></div></div>
          <Field label="Daftar nama atau kelompok" hint="Pisahkan setiap nama dengan baris baru."><Textarea rows={4} value={names} onChange={(e) => setNames(e.target.value)} /></Field>
          <div className="fac-pick" aria-live="polite">{picked || "Siapa yang akan mendapat giliran?"}</div>
          <Button variant="kunyit" onClick={pickRandom} disabled={!participants.length}>🎲 Pilih secara acak</Button>
        </Card>
        <Card className="fac-card space-y-4">
          <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="clock"/></div><div><h3 className="text-lg font-extrabold">Tantangan satu menit</h3><p className="text-xs text-muted">Quick challenge • 1 menit</p></div></div>
          <p className="text-sm leading-6 text-muted">Berikan tantangan: sebutkan sebanyak mungkin manfaat hutan, ancaman lingkungan, atau praktik baik pertanian dalam waktu yang tersedia.</p>
          <div className="fac-clock">{fmt(remaining)}</div>
          <div className="flex flex-wrap gap-2"><Button variant="kunyit" onClick={() => setRunning((v) => !v)}>{running ? "Jeda" : remaining === 0 ? "Mulai lagi" : "Mulai"}</Button><Button variant="secondary" onClick={() => { setRunning(false); setRemaining(seconds); }}>Atur ulang</Button><select className="rounded-xl border border-[#E1C9A1] bg-[#F6F1E8] px-3 text-sm font-bold" value={seconds} onChange={(e) => { const v = Number(e.target.value); setSeconds(v); setRemaining(v); setRunning(false); }}><option value={60}>1 menit</option><option value={90}>1,5 menit</option><option value={120}>2 menit</option><option value={180}>3 menit</option></select></div>
        </Card>
        <Card className="fac-card space-y-4">
          <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="dice"/></div><div><h3 className="text-lg font-extrabold">Tebak cepat: fakta atau mitos?</h3><p className="text-xs text-muted">Pemanasan pengetahuan • 3–5 menit</p></div></div>
          <div className="fac-prompt"><p className="text-xs font-extrabold uppercase tracking-wider text-[#B08D57]">Cara bermain</p><p className="mt-2 text-base font-semibold leading-7">Fasilitator membacakan pernyataan dari materi pelatihan. Peserta mengangkat tangan untuk “Fakta” atau “Mitos”, lalu jelaskan alasannya.</p></div>
          <p className="text-sm text-muted">Contoh topik: kebakaran lahan, fungsi sempadan sungai, patroli hutan, keanekaragaman hayati, dan praktik budidaya ramah lingkungan.</p>
          <span className="fac-tag">Tidak ada skor otomatis — utamakan alasan dan diskusi.</span>
        </Card>
      </div>
      <div className="fac-live-bridge"><div><p className="text-xs font-extrabold uppercase tracking-wider text-[#B08D57]">Ingin kuis yang dijawab peserta lewat ponsel?</p><h3 className="mt-1 text-lg font-extrabold">Gunakan sesi kuis langsung</h3><p className="mt-1 text-sm leading-6 text-[#F6F1E8]/80">Susun pertanyaan pilihan ganda, benar/salah, pilihan gambar, atau mencocokkan. Aktifkan gamifikasi untuk poin, bonus kecepatan, dan papan peringkat.</p></div><Link to="/app/aktivitas?baru=1" className="fac-bridge-link">Buat aktivitas kuis <span aria-hidden="true">→</span></Link></div>
    </div> : <div className="space-y-5">
      <div><h2 className="text-xl font-extrabold">Alat diskusi dan refleksi M&E</h2><p className="mt-1 text-sm text-muted">Gunakan untuk menangkap persepsi, menyusun prioritas, dan menyepakati tindak lanjut bersama.</p></div>
      <div className="fac-live-bridge"><div><p className="text-xs font-extrabold uppercase tracking-wider text-[#B08D57]">Interaksi langsung dengan peserta</p><h3 className="mt-1 text-lg font-extrabold">Pilih tipe pertanyaan yang sesuai</h3><p className="mt-1 text-sm leading-6 text-[#F6F1E8]/80">Awan kata untuk menangkap ide, skala Likert untuk persepsi, pengurutan untuk prioritas, tanya jawab untuk pertanyaan peserta, serta pin/peta untuk masukan spasial. Jawaban peserta masuk ke sesi dan dapat dianalisis di hasil aktivitas.</p></div><Link to="/app/aktivitas?baru=1" className="fac-bridge-link">Siapkan diskusi <span aria-hidden="true">→</span></Link></div>
      <Card className="fac-card space-y-4">
        <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="target"/></div><div><h3 className="text-lg font-extrabold">Cek suasana / refleksi cepat</h3><p className="text-xs text-muted">Pulse check • gambaran kondisi kelompok</p></div></div>
        <p className="text-sm text-muted">Minta setiap peserta memilih satu kondisi yang paling menggambarkan pengalaman mereka saat ini. Fasilitator mencatat jumlah pilihan secara manual.</p>
        <div className="grid gap-3 sm:grid-cols-3">{Object.keys(mood).map((k) => <button key={k} onClick={() => setMood((m) => ({ ...m, [k]: m[k] + 1 }))} className="fac-mood"><span className="text-3xl">{k.split(" ")[0]}</span><strong>{k.slice(3)}</strong><span className="fac-mood-count">{mood[k]}</span></button>)}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>{totalMood} tanggapan tercatat di perangkat ini.</span><Button size="sm" variant="secondary" onClick={() => setMood({ "😊 Berjalan baik": 0, "😐 Perlu perhatian": 0, "🙁 Butuh dukungan": 0 })}>Reset hitungan</Button></div>
      </Card>
      <Card className="fac-card space-y-4">
        <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="chat"/></div><div><h3 className="text-lg font-extrabold">Kartu pertanyaan diskusi</h3><p className="text-xs text-muted">Refleksi terarah • 10–20 menit</p></div></div>
        <div className="grid gap-2 sm:grid-cols-2">{prompts.map((p, i) => <button key={p.title} onClick={() => setSelectedPrompt(i)} className={`fac-discussion-prompt ${selectedPrompt === i ? "selected" : ""}`}><span className="text-xs font-extrabold text-[#B08D57]">TOPIK {i + 1}</span><strong>{p.title}</strong><span>{p.desc}</span></button>)}</div>
        <div className="fac-highlight"><span className="text-xs font-extrabold uppercase tracking-wider text-[#B08D57]">Pertanyaan terpilih</span><h4 className="mt-2 text-xl font-extrabold">{prompts[selectedPrompt].title}</h4><p className="mt-1 text-sm leading-6">{prompts[selectedPrompt].desc}</p></div>
      </Card>
      <Card className="fac-card space-y-4">
        <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="list"/></div><div><h3 className="text-lg font-extrabold">Prioritas bersama</h3><p className="text-xs text-muted">Urutkan isu • gunakan hasil musyawarah kelompok</p></div></div>
        <p className="text-sm text-muted">Susun isu dari yang paling mendesak. Gunakan tombol naik/turun setelah kelompok mencapai kesepakatan.</p>
        <ol className="space-y-2">{priority.map((p, i) => <li key={p} className="fac-priority"><span className="fac-priority-number">{i + 1}</span><strong>{p}</strong><span className="ml-auto flex gap-1"><button aria-label={`Naikkan ${p}`} disabled={i === 0} onClick={() => setPriority((a) => { const b = [...a]; [b[i - 1], b[i]] = [b[i], b[i - 1]]; return b; })}>↑</button><button aria-label={`Turunkan ${p}`} disabled={i === priority.length - 1} onClick={() => setPriority((a) => { const b = [...a]; [b[i + 1], b[i]] = [b[i], b[i + 1]]; return b; })}>↓</button></span></li>)}</ol>
        <Field label="Tambah isu prioritas"><div className="flex gap-2"><Input id="new-priority" placeholder="Contoh: akses bibit" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const el = e.currentTarget; if (el.value.trim()) { setPriority((a) => [...a, el.value.trim()]); el.value = ""; } } }} /><Button variant="secondary" onClick={() => { const el = document.getElementById("new-priority") as HTMLInputElement; if (el?.value.trim()) { setPriority((a) => [...a, el.value.trim()]); el.value = ""; } }}>Tambah</Button></div></Field>
      </Card>
      <Card className="fac-card space-y-4">
        <div className="flex items-center gap-3"><div className="fac-icon"><Glyph name="list"/></div><div><h3 className="text-lg font-extrabold">Rencana tindak lanjut</h3><p className="text-xs text-muted">Dari diskusi menjadi aksi yang bisa dipantau</p></div></div>
        <p className="text-sm text-muted">Catat kesepakatan, penanggung jawab, tenggat, dan bukti yang akan digunakan untuk memeriksa kemajuan.</p>
        {actions.map((a, i) => <div key={i} className="grid gap-3 rounded-xl border border-[#E1C9A1] bg-[#FBF8F1] p-4 sm:grid-cols-2"><Field label={`Isu / temuan ${i + 1}`}><Input value={a.issue} onChange={(e) => updateAction(i, "issue", e.target.value)} placeholder="Apa yang perlu ditangani?" /></Field><Field label="Tindakan yang disepakati"><Input value={a.action} onChange={(e) => updateAction(i, "action", e.target.value)} placeholder="Apa yang akan dilakukan?" /></Field><Field label="Penanggung jawab"><Input value={a.owner} onChange={(e) => updateAction(i, "owner", e.target.value)} placeholder="Nama / kelompok" /></Field><Field label="Tenggat waktu"><Input type="date" value={a.deadline} onChange={(e) => updateAction(i, "deadline", e.target.value)} /></Field><div className="sm:col-span-2"><Field label="Bukti / indikator penyelesaian"><Input value={a.evidence} onChange={(e) => updateAction(i, "evidence", e.target.value)} placeholder="Contoh: berita acara, foto, catatan patroli" /></Field></div><div className="sm:col-span-2 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setActions((x) => x.filter((_, j) => j !== i))} disabled={actions.length === 1}>Hapus baris</Button></div></div>)}
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setActions((a) => [...a, { issue: "", action: "", owner: "", deadline: "", evidence: "" }])}>+ Tambah tindak lanjut</Button><Button variant="kunyit" onClick={saveDraft}>Simpan draf di perangkat</Button><Button onClick={() => downloadCsv([["Isu/temuan", "Tindakan", "Penanggung jawab", "Tenggat", "Bukti/indikator"], ...actions.map((a) => [a.issue, a.action, a.owner, a.deadline, a.evidence])], "rencana-tindak-lanjut.csv")}>Ekspor CSV</Button></div>
        {saved && <p className="text-sm font-semibold text-[#47734E]" role="status">Draf tersimpan di perangkat ini.</p>}
        <Field label="Catatan diskusi tambahan"><Textarea rows={4} value={notes} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} placeholder="Catat poin penting, perbedaan pandangan, atau hal yang perlu diverifikasi…" /></Field>
        <p className="text-xs leading-5 text-muted">Catatan dan draf disimpan di penyimpanan lokal browser pada perangkat fasilitator, bukan ke database platform atau ke perangkat peserta. Ekspor CSV untuk menyimpan salinan.</p>
        <Button variant="secondary" onClick={() => downloadCsv([["Catatan diskusi"], [notes], [], ["Prioritas"], ...priority.map((p, i) => [`${i + 1}. ${p}`])], "catatan-diskusi.csv")}>Ekspor catatan & prioritas</Button>
      </Card>
    </div>}
  </div>;
}
