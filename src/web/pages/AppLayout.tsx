import { NavLink, Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import { Button, Loading } from "../components/ui";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/masuk" replace />;
  return <>{children}</>;
}

export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/masuk" replace />;
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${isActive ? "bg-batik text-white" : "text-muted hover:bg-batik-soft hover:text-batik"}`;
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="border-b border-line bg-white p-4 md:sticky md:top-0 md:h-dvh md:border-b-0 md:border-r">
        <p className="mb-4 text-lg font-extrabold tracking-tight text-batik">Interaktif M&amp;E</p>
        <nav className="flex gap-1 md:flex-col" aria-label="Menu utama">
          <NavLink to="/app" end className={link}>Beranda</NavLink>
          <NavLink to="/app/aktivitas" className={link}>Aktivitas</NavLink>
          <NavLink to="/app/perbandingan" className={link}>Perbandingan</NavLink>
          <NavLink to="/app/kunci-api" className={link}>Kunci API</NavLink>
          {user.role === "admin" && <NavLink to="/app/pengguna" className={link}>Pengguna</NavLink>}
        </nav>
        <div className="mt-4 border-t border-line pt-4 md:absolute md:bottom-4 md:left-4 md:right-4">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="mb-2 text-xs text-muted">{user.role === "admin" ? "Administrator" : "Fasilitator"}</p>
          <Button variant="secondary" size="sm" className="w-full" onClick={logout}>Keluar</Button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl p-4 md:p-8"><Outlet /></main>
    </div>
  );
}
