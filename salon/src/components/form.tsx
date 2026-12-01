"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { Result } from "@/lib/action-kit";
import { useT } from "./i18n";

/** An expired session cannot be fixed on the page: send the person back to the sign-in screen. */
export function leaveIfSignedOut(r: Result) { if (r.error?.startsWith("Session expired")) window.location.assign("/login"); }

/**
 * Calls a server action so a lost connection or a sleeping server never throws the person out of the page:
 * the call is tried again once when `retry` says a second attempt is harmless, then answers with a plain message.
 * After an update of the app the open page may call code that no longer exists: one reload fixes it.
 */
export async function callAction<T extends Result>(fn: () => Promise<T>, retry = false): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/Server Action|deployment/i.test(msg)) { try { if (Date.now() - Number(sessionStorage.getItem("vdm_reloaded") ?? 0) > 30000) { sessionStorage.setItem("vdm_reloaded", String(Date.now())); window.location.reload(); } } catch { /* no storage */ } }
      if (retry && attempt === 0) { await new Promise((r) => setTimeout(r, 1200)); continue; }
      return { error: "Connection problem. Check the internet and try again." } as T;
    }
  }
}

/** A form bound to a server action: shows the refusal message, resets itself after success when asked. */
export function ActionForm({ action, children, className, resetOnOk, onOk }: {
  action: (prev: Result, fd: FormData) => Promise<Result>; children: React.ReactNode; className?: string; resetOnOk?: boolean; onOk?: () => void;
}) {
  const t = useT();
  const [state, run, pending] = useActionState((prev: Result, fd: FormData) => callAction(() => action(prev, fd)), {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { leaveIfSignedOut(state); if (state.ok) { if (resetOnOk) ref.current?.reset(); onOk?.(); } }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    // Submitted by hand rather than through the form's action: the browser would otherwise empty the fields after
    // every attempt, including a refused one, and the person would have to type everything again.
    <form ref={ref} className={className} aria-busy={pending}
      onSubmit={(e) => { e.preventDefault(); if (pending) return; const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
      {children}
      {state.error && <p role="alert" className="mt-2 basis-full rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(state.error)}</p>}
    </form>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
