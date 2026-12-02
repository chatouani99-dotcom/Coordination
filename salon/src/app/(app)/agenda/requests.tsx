"use client";
import { useState, useTransition } from "react";
import { markReminded, setAppointmentStatus } from "../../actions-agenda";
import { callAction, leaveIfSignedOut } from "@/components/form";
import { useT } from "@/components/i18n";

type Pending = { id: string; by: string | null; label: string; detail: string; phone: string | null; confirm: string | null; decline: string | null };
type Reminder = { id: string; label: string; link: string | null };

/** What the desk has to answer today: bookings made online or added by a master, and tomorrow's clients to remind on WhatsApp. */
export function Requests({ pending, reminders }: { pending: Pending[]; reminders: Reminder[] }) {
  const t = useT();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const act = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await callAction(fn, true); leaveIfSignedOut(r); setError(r.error ?? ""); });
  return (
    <div className="mb-3 grid gap-3 lg:grid-cols-2">
      {pending.length > 0 && (
        <section className="card border-warn p-3">
          <h2 className="eyebrow mb-2 text-warn">{t("Bookings to confirm")} ({pending.length})</h2>
          <ul className="divide-y divide-line">
            {pending.map((p) => (
              <li key={p.id} className="py-2">
                <div className="text-sm font-semibold capitalize">{p.label}</div>
                {p.by && <div className="text-[13px] font-semibold text-warn">{t("Added by {name}", { name: p.by })}</div>}
                <div className="text-[13px] text-muted">{p.detail}{p.phone ? ` · ${p.phone}` : ""}</div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {/* Confirming opens WhatsApp with the message ready; the booking is confirmed either way. */}
                  <a href={p.confirm ?? "#"} target={p.confirm ? "_blank" : undefined} rel="noreferrer" className="btn btn-sm btn-primary" aria-disabled={busy}
                    onClick={(e) => { if (!p.confirm) e.preventDefault(); act(() => setAppointmentStatus(p.id, "booked")); }}>{t("Confirm")}{p.confirm ? " + WhatsApp" : ""}</a>
                  <a href={p.decline ?? "#"} target={p.decline ? "_blank" : undefined} rel="noreferrer" className="btn btn-sm btn-danger"
                    onClick={(e) => { if (!p.decline) e.preventDefault(); act(() => setAppointmentStatus(p.id, "cancelled")); }}>{t("Decline")}</a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reminders.length > 0 && (
        <section className="card p-3">
          <h2 className="eyebrow mb-2">{t("Reminders for tomorrow")} ({reminders.length})</h2>
          <ul className="divide-y divide-line">
            {reminders.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="num text-sm">{r.label}</span>
                {r.link
                  ? <a href={r.link} target="_blank" rel="noreferrer" className="btn btn-sm" onClick={() => act(() => markReminded(r.id))}>WhatsApp</a>
                  : <button className="btn btn-sm" onClick={() => act(() => markReminded(r.id))}>{t("Done")}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit lg:col-span-2">{t(error)}</p>}
    </div>
  );
}
