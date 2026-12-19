import { NavLink, Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import { Button, Loading } from "../components/ui";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/masuk" replace />;
  return <>{children}</>;
}

const navItems = [
  { to: "/app", label: "Beranda", icon: "home", end: true },
  { to: "/app/fasilitasi", label: "Fasilitasi & data", icon: "activity" },
  { to: "/app/pre-post", label: "Pre-Post Test", icon: "compare" },
  { to: "/app/games", label: "Games", icon: "spark" },
  { to: "/app/ruang-fasilitasi", label: "Ruang fasilitasi", icon: "spark" },
  { to: "/app/perbandingan", label: "Perbandingan", icon: "compare" },
  { to: "/app/kunci-api", label: "Kunci API", icon: "key" },
];

function NavGlyph({ name }: { name: string }) {
  const d: Record<string, string> = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    activity: "M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h4",
    spark: "m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
    compare: "M4 5h7v14H4z M13 5h7v14h-7z M7 9h1 M16 9h1",
    key: "M8 14a5 5 0 1 1 4.8-6.4L21 7v4h-3v3h-3v-3h-2.2A5 5 0 0 1 8 14z M8 9h.01",
    users: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M20 21v-2a4 4 0 0 0-3-3.9",
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d[name] ?? d.spark}/></svg>;
}

export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/masuk" replace />;
  const link = ({ isActive }: { isActive: boolean }) => `app-nav-link ${isActive ? "active" : ""}`;
  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="brand-lockup"><div className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="27" height="27" fill="none"><path d="M16 26V13m0 7c-7 0-10-4-10-10 6 0 10 3 10 10Zm0-4c0-6 4-10 10-10 0 6-4 10-10 10Z" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/><path d="M10 27h12" stroke="#B08D57" strokeWidth="2.5" strokeLinecap="round"/></svg></div><div><p className="text-[15px] font-extrabold tracking-tight">Interaktif M&amp;E</p><p className="text-[10px] font-bold uppercase tracking-[.16em] text-muted">Mencatat Alam • Merawat Masa Depan</p></div></div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="flex gap-1 md:flex-col" aria-label="Menu utama">
          {navItems.map(n=><NavLink key={n.to} to={n.to} end={n.end} className={link}><span className="nav-icon"><NavGlyph name={n.icon}/></span>{n.label}</NavLink>)}
          {user.role === "admin" && <NavLink to="/app/pengguna" className={link}><span className="nav-icon"><NavGlyph name="users"/></span>Pengguna</NavLink>}
        </nav>
        <div className="sidebar-help"><div className="help-spark">✦</div><p className="text-sm font-extrabold">Butuh bantuan?</p><p className="mt-1 text-xs leading-5 text-muted">Pelajari cara membuat aktivitas dan menjalankan sesi.</p><NavLink to="/app/panduan" className="mt-3 inline-flex text-xs font-extrabold text-batik hover:underline">Buka panduan →</NavLink></div>
        <div className="sidebar-profile"><div className="profile-avatar">{user.name.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{user.name}</p><p className="text-xs text-muted">{user.role === "admin" ? "Administrator" : "Fasilitator"}</p></div><button onClick={logout} className="logout-button" title="Keluar" aria-label="Keluar">↗</button></div>
      </aside>
      <main className="app-main"><div className="app-topbar"><div><span className="text-xs font-bold uppercase tracking-wider text-muted">Workspace</span><p className="text-sm font-extrabold">Monitoring &amp; Evaluation</p></div><NavLink to="/app/panduan" className="topbar-help">? <span>Pusat bantuan</span></NavLink></div><div className="app-content"><Outlet /></div></main>
    </div>
  );
}
