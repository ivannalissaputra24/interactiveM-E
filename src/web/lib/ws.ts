import type { ClientMsg, RoomState, ServerMsg } from "../../shared/messages";
import type { Answer } from "../../shared/questions";

export type Link = "connecting" | "online" | "offline";

/** WebSocket with automatic reconnect and an outbox: answers are re-sent until the server acknowledges them. */
export class RoomSocket {
  private ws: WebSocket | null = null;
  private closed = false;
  private tries = 0;
  private outbox = new Map<string, { msg: ClientMsg; resolve: (r: { ok: boolean; error?: string }) => void }>();
  offset = 0; // server clock minus local clock

  constructor(
    private url: () => string,
    private on: { state: (s: RoomState) => void; link: (l: Link) => void; ended?: () => void; denied?: (status: string) => void; pending?: (n: number) => void },
    private storeKey?: string,
  ) {
    // Answers that were still waiting for an acknowledgement when the page was closed or reloaded are sent again.
    // The server ignores a request id it has already stored, so a re-send can never create a duplicate.
    if (this.storeKey) for (const msg of this.restore()) this.outbox.set((msg as { requestId: string }).requestId, { msg, resolve: () => {} });
    this.open();
  }

  private restore(): ClientMsg[] {
    try { const raw = localStorage.getItem(this.storeKey!); return raw ? (JSON.parse(raw) as ClientMsg[]).filter((m) => m.t === "answer").slice(0, 100) : []; } catch { return []; }
  }
  private persist() {
    this.on.pending?.(this.outbox.size);
    if (!this.storeKey) return;
    try {
      if (this.outbox.size) localStorage.setItem(this.storeKey, JSON.stringify([...this.outbox.values()].map((o) => o.msg)));
      else localStorage.removeItem(this.storeKey);
    } catch { /* storage full or blocked: in-memory outbox still works */ }
  }

  private open() {
    if (this.closed) return;
    this.on.link("connecting");
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => { this.persist(); this.tries = 0; this.on.link("online"); for (const { msg } of this.outbox.values()) ws.send(JSON.stringify(msg)); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === "state") { this.offset = m.state.serverNow - Date.now(); this.on.state(m.state); }
      else if (m.t === "ack") { const o = this.outbox.get(m.requestId); if (o) { this.outbox.delete(m.requestId); this.persist(); o.resolve({ ok: m.ok, error: m.error }); } }
      else if (m.t === "ended") this.on.ended?.();
    };
    ws.onclose = () => {
      this.on.link("offline");
      if (this.closed) return;
      // 4xx on upgrade shows up as an immediate close without ever opening.
      this.tries++;
      setTimeout(() => this.open(), Math.min(1000 * 2 ** Math.min(this.tries, 4), 15000));
    };
  }

  send(msg: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)); }

  answer(questionId: string, answer: Answer) {
    const requestId = crypto.randomUUID();
    const msg: ClientMsg = { t: "answer", questionId, answer, requestId };
    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      this.outbox.set(requestId, { msg, resolve });
      this.persist();
      this.send(msg);
    });
  }

  close() { this.closed = true; this.ws?.close(); }
}
