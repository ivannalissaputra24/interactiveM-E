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
  { to: "/app", label: "Beranda", icon: "⌂", end: true },
  { to: "/app/aktivitas", label: "Aktivitas", icon: "▦" },
  { to: "/app/perbandingan", label: "Perbandingan", icon: "◫" },
  { to: "/app/kunci-api", label: "Kunci API", icon: "⌘" },
];

export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/masuk" replace />;
  const link = ({ isActive }: { isActive: boolean }) => `app-nav-link ${isActive ? "active" : ""}`;
  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="brand-lockup"><div className="brand-mark">M<span>+</span></div><div><p className="text-[15px] font-extrabold tracking-tight">Interaktif M&amp;E</p><p className="text-[10px] font-bold uppercase tracking-[.16em] text-muted">Learning &amp; Insights</p></div></div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="flex gap-1 md:flex-col" aria-label="Menu utama">
          {navItems.map(n=><NavLink key={n.to} to={n.to} end={n.end} className={link}><span className="nav-icon">{n.icon}</span>{n.label}</NavLink>)}
          {user.role === "admin" && <NavLink to="/app/pengguna" className={link}><span className="nav-icon">♙</span>Pengguna</NavLink>}
        </nav>
        <div className="sidebar-help"><div className="help-spark">✦</div><p className="text-sm font-extrabold">Butuh bantuan?</p><p className="mt-1 text-xs leading-5 text-muted">Pelajari cara membuat aktivitas dan menjalankan sesi.</p><NavLink to="/app/panduan" className="mt-3 inline-flex text-xs font-extrabold text-batik hover:underline">Buka panduan →</NavLink></div>
        <div className="sidebar-profile"><div className="profile-avatar">{user.name.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{user.name}</p><p className="text-xs text-muted">{user.role === "admin" ? "Administrator" : "Fasilitator"}</p></div><button onClick={logout} className="logout-button" title="Keluar" aria-label="Keluar">↗</button></div>
      </aside>
      <main className="app-main"><div className="app-topbar"><div><span className="text-xs font-bold uppercase tracking-wider text-muted">Workspace</span><p className="text-sm font-extrabold">Monitoring &amp; Evaluation</p></div><NavLink to="/app/panduan" className="topbar-help">? <span>Pusat bantuan</span></NavLink></div><div className="app-content"><Outlet /></div></main>
    </div>
  );
}
