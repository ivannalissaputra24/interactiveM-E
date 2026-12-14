import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" | "kunyit"; size?: "sm" | "md" | "lg" };
export function Button({ variant = "primary", size = "md", className = "", ...p }: BtnProps) {
  const v = {
    primary: "bg-batik text-white hover:bg-batik-dark",
    secondary: "bg-white text-ink border border-line hover:border-batik hover:text-batik",
    ghost: "text-muted hover:bg-batik-soft hover:text-batik",
    danger: "bg-sirih-soft text-sirih hover:bg-sirih hover:text-white",
    kunyit: "bg-kunyit text-ink hover:brightness-95",
  }[variant];
  const s = { sm: "px-3 py-1.5 text-sm", md: "px-4 py-2.5 text-sm", lg: "px-6 py-3.5 text-base" }[size];
  return <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none ${v} ${s} ${className}`} />;
}

export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) =>
  <section className={`rounded-2xl border border-line bg-white p-5 ${className}`}>{children}</section>;

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm placeholder:text-muted/60 focus:border-batik";
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ""}`} />;

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-daun peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-kunyit after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
    </label>
  );
}

export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`max-h-[90dvh] w-full overflow-auto rounded-2xl bg-white p-6 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><Button variant="ghost" size="sm" onClick={onClose} aria-label="Tutup">Tutup</Button></div>
        {children}
      </div>
    </div>
  );
}

export const ErrorNote = ({ children }: { children?: ReactNode }) => children ? <p role="alert" className="rounded-xl bg-sirih-soft px-3.5 py-2.5 text-sm font-medium text-sirih">{children}</p> : null;
export const Loading = () => <p className="p-8 text-sm text-muted" role="status">Memuat…</p>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-2xl border border-dashed border-line bg-white/60 p-10 text-center"><p className="font-bold">{title}</p><div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div></div>
);
