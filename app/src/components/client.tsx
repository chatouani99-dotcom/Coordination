"use client";

import { useEffect, useRef, useState } from "react";

/** Réduit une photo à 1600 px en JPEG avant l'envoi : un chantier n'a pas toujours un bon réseau. */
async function compress(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; }
}

export function PhotoInput({ name = "photos", label, busyLabel }: { name?: string; label: string; busyLabel: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy: boolean; n: number }>({ busy: false, n: 0 });
  return (
    <label className="btn btn-sm cursor-pointer">
      <input ref={ref} type="file" name={name} accept="image/*" multiple className="sr-only" onChange={async (e) => {
        const files = [...(e.target.files ?? [])];
        if (!files.length) return setState({ busy: false, n: 0 });
        setState({ busy: true, n: files.length });
        const dt = new DataTransfer();
        for (const f of files) dt.items.add(await compress(f));
        if (ref.current) ref.current.files = dt.files;
        setState({ busy: false, n: files.length });
      }} />
      <span aria-hidden>📷</span> {state.busy ? busyLabel : label}{state.n > 0 && !state.busy ? ` (${state.n})` : ""}
    </label>
  );
}

export function CopyButton({ text, label, doneLabel, className = "btn btn-sm" }: { text: string; label: string; doneLabel: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch {
        const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      setDone(true); setTimeout(() => setDone(false), 2000);
    }}>{done ? doneLabel : label}</button>
  );
}

/** Bouton de suppression : demande confirmation avant d'envoyer le formulaire. */
export function ConfirmButton({ children, message, className = "btn btn-sm text-crit", formAction }: {
  children: React.ReactNode; message: string; className?: string; formAction?: (fd: FormData) => void | Promise<void>;
}) {
  return <button className={className} formAction={formAction} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}

/** Menu déroulant : se referme quand on choisit une entrée ou qu'on touche ailleurs. */
export function Dropdown({ className, summary, children }: { className?: string; summary: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <details ref={ref} className={className} onClick={(e) => { if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false; }}>
      {summary}
      {children}
    </details>
  );
}

/** Zone défilante du planning : à l'ouverture, elle se place sur la date du jour. */
export function GanttScroll({ todayX, className, children }: { todayX: number | null; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && todayX != null) el.scrollLeft = Math.max(0, todayX - el.clientWidth * 0.45);
  }, [todayX]);
  return <div ref={ref} className={className} dir="ltr">{children}</div>;
}
