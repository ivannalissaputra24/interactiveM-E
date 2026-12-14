import { useEffect, useRef, useState } from "react";
import { RoomSocket, type Link } from "./ws";
import type { RoomState } from "../../shared/messages";

export const wsBase = () => location.origin.replace(/^http/, "ws");
export const joinUrl = (code: string) => `${location.origin}/gabung/${code}`;

export function useNow(ms = 250) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

/** Connects to a session room and keeps the latest state. */
export function useRoom(url: string | null, storeKey?: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [link, setLink] = useState<Link>("connecting");
  const [ended, setEnded] = useState(false);
  const [pending, setPending] = useState(0);
  const sock = useRef<RoomSocket | null>(null);
  useEffect(() => {
    if (!url) return;
    const s = new RoomSocket(() => url, { state: (st) => { setState(st); if (st.status === "ended") setEnded(true); }, link: setLink, ended: () => setEnded(true), pending: setPending }, storeKey);
    sock.current = s;
    return () => s.close();
  }, [url, storeKey]);
  return { state, link, ended, sock, pending };
}
