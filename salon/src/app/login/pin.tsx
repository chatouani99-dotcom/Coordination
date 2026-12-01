"use client";
import { useEffect, useState, useTransition } from "react";
import { login } from "../actions";
import type { Result } from "@/lib/action-kit";
import { ActionForm, callAction } from "@/components/form";
import { tr, type Locale } from "@/lib/i18n";

type Member = { id: string; name: string; role: string; color: string; locale: Locale };
const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Caisse", master: "Master" };

/** Tap your name, type your PIN. The pad speaks the language of the chosen account. */
export function PinLogin({ team }: { team: Member[] }) {
  const [who, setWho] = useState<Member | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const t = tr(who?.locale ?? "fr");

  const submit = (p: string) => start(async () => {
    const r = await callAction(() => login(who!.id, p));
    if (r.error) { setError(r.error); setPin(""); return; }
    window.location.assign("/agenda");
  });
  const press = (d: string) => { if (pending || pin.length >= 8) return; setError(""); setPin(pin + d); };
  useEffect(() => {
    if (!who) return;
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter" && pin.length >= 4) submit(pin);
      else if (e.key === "Escape") { setWho(null); setPin(""); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  if (!who) return (
    <div className="grid w-full grid-cols-2 gap-3">
      {team.map((m) => (
        <button key={m.id} onClick={() => { setWho(m); setPin(""); setError(""); }} className="card flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 p-3 transition hover:border-brand">
          <span className="flex h-10 w-10 items-center justify-center rounded-full text-base font-bold text-white" style={{ background: m.color }}>{m.name[0]}</span>
          <span className="font-semibold">{m.name}</span>
          <span className="text-xs text-muted">{tr(m.locale)(ROLE[m.role])}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="w-full max-w-xs">
      <button onClick={() => { setWho(null); setPin(""); setError(""); }} className="btn btn-sm mb-4">← {who.name}</button>
      <div className="mb-2 flex h-12 items-center justify-center gap-3" aria-label="PIN">
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-3.5 w-3.5 rounded-full border-2 border-brand ${i < pin.length ? "bg-brand" : ""}`} />)}
      </div>
      <p role="alert" className="mb-2 min-h-5 text-center text-sm font-semibold text-crit">{error && t(error)}</p>
      <div className="grid grid-cols-3 gap-2.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)} className="btn h-16 text-2xl font-semibold">{d}</button>)}
        <button onClick={() => setPin(pin.slice(0, -1))} className="btn h-16 text-xl" aria-label="Delete">⌫</button>
        <button onClick={() => press("0")} className="btn h-16 text-2xl font-semibold">0</button>
        <button onClick={() => submit(pin)} disabled={pin.length < 4 || pending} className="btn btn-primary h-16 text-base">{t("OK")}</button>
      </div>
    </div>
  );
}

export function SalonCode({ action }: { action: (prev: Result, fd: FormData) => Promise<Result> }) {
  return (
    <ActionForm action={action} onOk={() => window.location.reload()} className="card w-full p-5">
      <label className="label" htmlFor="code">Code du salon</label>
      <input id="code" name="code" type="password" autoComplete="off" required autoFocus className="field" />
      <p className="mt-2 text-[13px] text-muted">À saisir une seule fois sur cet appareil.</p>
      <button className="btn btn-primary mt-4 w-full">Continuer</button>
    </ActionForm>
  );
}
