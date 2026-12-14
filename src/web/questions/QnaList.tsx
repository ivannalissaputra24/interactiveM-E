import { t, useLang } from "../lib/i18n";
import type { QnaItem } from "../../shared/messages";

/** Q&A questions sorted by votes. Participants can vote while the question is open; each phone votes once per question. */
export function QnaList({ items, onVote, big }: { items: QnaItem[]; onVote?: (id: string) => void; big?: boolean }) {
  useLang();
  if (!items.length) return <p className="text-muted">{t("Belum ada pertanyaan yang masuk.")}</p>;
  return (
    <ol className="space-y-2" aria-label={t("Pertanyaan dari peserta")}>
      {items.map((it) => (
        <li key={it.id} className={`flex items-start gap-3 rounded-2xl bg-paper ${big ? "p-4 text-xl" : "p-3 text-sm"}`}>
          <div className="flex-1 break-words">{it.text}</div>
          {onVote ? (
            <button onClick={() => onVote(it.id)} disabled={it.voted} aria-label={it.voted ? t("Sudah didukung, {n} dukungan", { n: it.votes }) : t("Dukung pertanyaan ini, {n} dukungan", { n: it.votes })} className={`flex shrink-0 flex-col items-center rounded-xl border-2 px-3 py-1.5 font-bold ${it.voted ? "border-batik bg-batik text-white" : "border-line bg-white text-batik"}`}>
              <span aria-hidden>▲</span><span className="tabular-nums">{it.votes}</span>
            </button>
          ) : <span className="shrink-0 rounded-xl bg-batik-soft px-3 py-1.5 font-bold tabular-nums text-batik" title={t("Dukungan")}>▲ {it.votes}</span>}
        </li>
      ))}
    </ol>
  );
}
