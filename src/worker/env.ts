export interface Env {
  DB: D1Database;
  SESSION_ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
}

export type Role = "admin" | "facilitator";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type AppEnv = { Bindings: Env; Variables: { user: AuthUser } };
