import { useState } from "react";
import { Card } from "../components/ui";

const sections = [
  { title: "Memulai dari dashboard", icon: "✦", body: "Dashboard menampilkan ringkasan aktivitas, sesi, peserta, dan jawaban. Gunakan menu Aktivitas untuk membuat kegiatan M&E baru atau membuka kegiatan yang sudah ada.", steps: ["Buka menu Aktivitas.", "Pilih buat aktivitas baru dan lengkapi informasi kegiatan.", "Simpan, lalu buka aktivitas untuk mengatur putaran dan pertanyaan."] },
  { title: "Fasilitasi & pengumpulan data", icon: "◉", body: "Gunakan jenis aktivitas ini untuk FGD, konsultasi, refleksi, survei partisipatif, dan pengumpulan data. Tidak ada kompetisi atau leaderboard. Fasilitator dapat mengendalikan pertanyaan satu per satu atau membuka mode mandiri.", steps: ["Buat aktivitas dengan jenis Fasilitasi & pengumpulan data.", "Susun pertanyaan dan atur kunci jawaban hanya jika memang ada jawaban benar.", "Untuk sesi terpandu, mulai sesi langsung dan gunakan mode presentasi; buka/tutup jawaban lalu lanjutkan slide.", "Untuk mode mandiri, pilih Mode mandiri. Peserta mengisi pertanyaan sesuai alur tanpa menunggu fasilitator.", "Setelah sesi mandiri, buka hasil untuk meninjau jawaban per pertanyaan."] },
  { title: "Pre-test & post-test", icon: "✓", body: "Gunakan aktivitas evaluasi pelatihan untuk mengukur perubahan pengetahuan. Pre-test dan post-test disimpan sebagai putaran dalam aktivitas yang sama agar hasil dapat dibandingkan.", steps: ["Buat aktivitas jenis Pre-test & post-test.", "Susun putaran Pre-test dan pertanyaan awal.", "Tambahkan putaran Post-test dan salin pertanyaan dari Pre-test agar pertanyaan tertaut.", "Jalankan sesi untuk putaran yang sesuai pada awal dan akhir pelatihan.", "Buka hasil dan gunakan analisis pre/post untuk melihat perubahan skor."] },
  { title: "Games & kompetisi", icon: "🏁", body: "Gunakan aktivitas games untuk kuis kompetitif, tantangan individu atau tim, balapan berbasis poin, dan streak bonus. Skor tertinggi dapat menang tanpa harus menjadi peserta tercepat.", steps: ["Buat aktivitas jenis Games & kompetisi.", "Siapkan pertanyaan, poin, dan batas waktu.", "Atur gamifikasi, leaderboard, bonus kecepatan, dan streak di pengaturan aktivitas.", "Mulai permainan dan tampilkan layar presentasi kepada peserta.", "Gunakan hasil akhir untuk melihat skor dan pemenang."] },
  { title: "Menjalankan sesi langsung", icon: "◉", body: "Sesi langsung memungkinkan fasilitator mengendalikan alur pertanyaan sementara jawaban peserta masuk secara real-time.", steps: ["Buka aktivitas lalu buat sesi.", "Bagikan kode atau QR kepada peserta.", "Tunggu peserta masuk ke ruang tunggu, lalu pilih Mulai sesi.", "Gunakan Buka jawaban dan Tutup jawaban untuk mengendalikan respons.", "Gunakan Berikutnya untuk berpindah pertanyaan dan Akhiri sesi saat selesai."] },
  { title: "Menggunakan survei mandiri", icon: "▤", body: "Mode survei memungkinkan peserta mengisi seluruh pertanyaan secara mandiri melalui tautan atau kode sesi, tanpa menunggu fasilitator membuka pertanyaan satu per satu.", steps: ["Pilih mode survei saat membuat sesi.", "Bagikan tautan atau QR kepada peserta.", "Pantau jumlah respons pada halaman host.", "Tutup survei ketika periode pengisian berakhir."] },
  { title: "Membaca hasil dan analisis", icon: "▥", body: "Halaman Hasil menyajikan ringkasan, indikator, analisis per pertanyaan, pengetahuan, pre/post, partisipasi, dan jawaban terbuka. Gunakan filter sesi, putaran, atau demografi untuk membandingkan kelompok.", steps: ["Buka aktivitas lalu pilih Hasil.", "Pilih filter yang ingin dianalisis.", "Jelajahi tab sesuai kebutuhan analisis.", "Gunakan Ekspor data untuk mengunduh workbook dan format data yang tersedia."] },
  
  { title: "Perbandingan dan pengelolaan", icon: "⌘", body: "Gunakan Perbandingan untuk melihat hasil antaraktivitas. Menu Kunci API dan Pengguna tersedia sesuai hak akses akun.", steps: ["Pastikan aktivitas yang dibandingkan memiliki indikator atau ukuran yang relevan.", "Periksa definisi indikator dan periode sebelum menarik kesimpulan.", "Administrator dapat mengelola akun dan akses melalui menu Pengguna."] },
];

export default function Help() {
  const [open, setOpen] = useState(0);
  return <div className="help-page space-y-6">
    <header className="hero-panel">
      <div className="relative z-10 max-w-3xl">
        <span className="eyebrow">PUSAT BANTUAN</span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white md:text-4xl">Panduan menggunakan Interaktif M&amp;E</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/80 md:text-base">Petunjuk praktis untuk fasilitator dan administrator - dari menyiapkan aktivitas sampai membaca hasil monitoring dan evaluasi.</p>
      </div>
      <div className="hero-orb" aria-hidden="true">?</div>
    </header>
    <div className="grid gap-3 sm:grid-cols-3">
      {[{n:"01",t:"Siapkan",d:"Buat aktivitas dan pertanyaan."},{n:"02",t:"Fasilitasi",d:"Jalankan sesi dan libatkan peserta."},{n:"03",t:"Pelajari",d:"Analisis, bandingkan, dan ekspor hasil."}].map(x=><Card key={x.n} className="guide-step"><span className="step-number">{x.n}</span><h2 className="mt-3 font-extrabold">{x.t}</h2><p className="mt-1 text-sm text-muted">{x.d}</p></Card>)}
    </div>
    <section className="space-y-3">
      <div><h2 className="text-xl font-extrabold">Panduan berdasarkan kebutuhan</h2><p className="mt-1 text-sm text-muted">Pilih topik untuk melihat langkah-langkahnya.</p></div>
      {sections.map((s,i)=><article key={s.title} className={`help-accordion ${open===i?"is-open":""}`}>
        <button className="flex w-full items-center gap-4 p-4 text-left md:p-5" aria-expanded={open===i} onClick={()=>setOpen(open===i?-1:i)}>
          <span className="help-icon">{s.icon}</span><span className="min-w-0 flex-1"><span className="block text-xs font-bold uppercase tracking-wider text-muted">Panduan {String(i+1).padStart(2,"0")}</span><span className="mt-0.5 block font-extrabold">{s.title}</span></span><span className="text-xl text-muted">{open===i?"−":"+"}</span>
        </button>
        {open===i&&<div className="border-t border-line px-5 pb-5 pt-4 md:pl-[5.25rem]"><p className="max-w-3xl text-sm leading-6 text-muted">{s.body}</p><ol className="mt-4 grid max-w-3xl gap-2">{s.steps.map((step,j)=><li key={j} className="flex gap-3 text-sm leading-6"><span className="guide-bullet">{j+1}</span><span>{step}</span></li>)}</ol></div>}
      </article>)}
    </section>
    <Card className="border-0 bg-[#eef3ff]">
      <h2 className="font-extrabold">Tips untuk fasilitator</h2><ul className="mt-3 grid gap-2 text-sm text-muted md:grid-cols-2"><li>• Uji sesi dan QR sebelum peserta hadir.</li><li>• Siapkan instruksi singkat untuk peserta.</li><li>• Gunakan mode anonim bila identitas tidak diperlukan.</li><li>• Simpan hasil dan periksa kelengkapan data setelah sesi.</li></ul>
    </Card>
  </div>;
}
