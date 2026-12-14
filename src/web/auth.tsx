import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type User } from "./lib/api";

interface Ctx { user: User | null; needsSetup: boolean; loading: boolean; refresh: () => Promise<void>; logout: () => Promise<void> }
const AuthCtx = createContext<Ctx>(null as never);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState<{ user: User | null; needsSetup: boolean; loading: boolean }>({ user: null, needsSetup: false, loading: true });
  const refresh = async () => {
    try { const r = await api("/api/auth/status"); set({ user: r.user, needsSetup: r.needsSetup, loading: false }); }
    catch { set((s) => ({ ...s, loading: false })); }
  };
  useEffect(() => { refresh(); }, []);
  const logout = async () => { await api("/api/auth/logout", { method: "POST", body: {} }); await refresh(); };
  return <AuthCtx.Provider value={{ ...state, refresh, logout }}>{children}</AuthCtx.Provider>;
}
