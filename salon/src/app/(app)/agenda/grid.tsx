"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ApptItem, ApptStatus } from "@/db/schema";
import { CLOSE_MIN, hhmm, mad, OPEN_MIN, SLOT_MIN } from "@/lib/format";
import { addAppointmentItem, saveAppointment, setAppointmentStatus, type Result } from "../../actions";
import { Dialog, leaveIfSignedOut } from "@/components/form";
import { useT } from "@/components/i18n";

type Master = { id: string; name: string; color: string };
type Svc = { id: string; category: string; name: string; priceCents: number; durationMin: number; variablePrice: boolean };
type Appt = {
  id: string; day: string; startMin: number; durationMin: number; masterId: string; clientName: string; clientPhone: string | null;
  items: ApptItem[]; status: ApptStatus; note: string | null; ticketId: number | null;
};
type Draft = { id?: string; masterId: string; startMin: number; durationMin: number | null; clientName: string; clientPhone: string; serviceIds: string[]; note: string };

const ROW = 46; // px per 30 minutes: tall enough for a finger
const px = (min: number) => (min / SLOT_MIN) * ROW;
const STATUS_LABEL: Record<ApptStatus, string> = { booked: "Booked", arrived: "Arrived", done: "Finished", noshow: "No-show", cancelled: "Cancelled", pending: "To confirm" };

export function AgendaGrid({ day, nowMin, masters, appts, services, clients, desk }: {
  day: string; nowMin: number | null; masters: Master[]; appts: Appt[]; services: Svc[]; clients: { name: string; phone: string | null }[]; desk: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = appts.find((a) => a.id === openId) ?? null;
  const busy = !!draft || !!open;

  // The desk and the phones look at the same day: refresh quietly while nobody is typing.
  useEffect(() => {
    if (busy) return;
    const i = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 20000);
    return () => clearInterval(i);
  }, [busy, router]);

  const slots = useMemo(() => Array.from({ length: (CLOSE_MIN - OPEN_MIN) / SLOT_MIN }, (_, i) => OPEN_MIN + i * SLOT_MIN), []);
  if (!masters.length) return <p className="card p-6 text-muted">{t("No master yet. Add the team first.")}</p>;

  return (
    <>
      {desk && <button className="btn btn-primary mb-3" onClick={() => setDraft({ masterId: masters[0].id, startMin: Math.min(CLOSE_MIN - 60, Math.max(OPEN_MIN, Math.ceil((nowMin ?? OPEN_MIN) / 30) * 30)), durationMin: null, clientName: "", clientPhone: "", serviceIds: [], note: "" })}>+ {t("New appointment")}</button>}
      <div className="card overflow-x-auto">
        <div className="flex" style={{ minWidth: 56 + masters.length * 150 }}>
          <div className="w-14 shrink-0 border-r border-line">
            <div className="h-10 border-b border-line" />
            {slots.map((m) => <div key={m} className="num pr-1.5 text-right text-[11.5px] text-muted" style={{ height: ROW }}>{m % 60 === 0 ? hhmm(m) : ""}</div>)}
          </div>
          {masters.map((m) => (
            <div key={m.id} className="min-w-0 flex-1 border-r border-line last:border-r-0">
              <div className="flex h-10 items-center justify-center gap-2 border-b border-line text-sm font-bold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}
              </div>
              <div className="relative" style={{ height: px(CLOSE_MIN - OPEN_MIN) }}>
                {slots.map((s) => desk
                  ? <button key={s} aria-label={`${m.name} ${hhmm(s)}`} onClick={() => setDraft({ masterId: m.id, startMin: s, durationMin: null, clientName: "", clientPhone: "", serviceIds: [], note: "" })}
                      className={`absolute inset-x-0 cursor-pointer border-line hover:bg-brand-soft ${s % 60 === 0 ? "border-t" : "border-t border-dashed"}`} style={{ top: px(s - OPEN_MIN), height: ROW }} />
                  : <div key={s} className={`absolute inset-x-0 border-line ${s % 60 === 0 ? "border-t" : "border-t border-dashed"}`} style={{ top: px(s - OPEN_MIN), height: ROW }} />)}
                {nowMin !== null && nowMin >= OPEN_MIN && nowMin <= CLOSE_MIN && <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-crit" style={{ top: px(nowMin - OPEN_MIN) }} />}
                {appts.filter((a) => a.masterId === m.id).map((a) => {
                  const faded = a.status === "done" || a.status === "noshow";
                  return (
                    <button key={a.id} onClick={() => setOpenId(a.id)}
                      className={`absolute inset-x-1 z-[5] flex cursor-pointer flex-col items-stretch justify-start overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-[12.5px] leading-tight shadow-sm ${faded ? "opacity-60" : ""}`}
                      style={{ top: px(a.startMin - OPEN_MIN) + 1, height: Math.max(px(a.durationMin) - 2, 28), borderColor: m.color, background: a.status === "arrived" ? `${m.color}55` : `${m.color}22` }}>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="truncate font-bold">{a.clientName}</span>
                        <span className="num shrink-0 text-[11px] text-muted">{hhmm(a.startMin)}</span>
                      </div>
                      <div className="truncate text-muted">{a.items.map((i) => i.name).join(" + ")}</div>
                      {a.status !== "booked" && <span className={`pill mt-0.5 !px-1.5 !py-0 ${a.status === "arrived" ? "bg-ok-soft text-ok" : a.status === "noshow" ? "bg-crit-soft text-crit" : "bg-sunk text-muted"}`}>{a.ticketId ? `✓ ${t("Paid")}` : t(STATUS_LABEL[a.status])}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {draft && <BookingDialog day={day} draft={draft} masters={masters} services={services} clients={clients} onClose={() => setDraft(null)} />}
      {open && <DetailDialog a={open} master={masters.find((m) => m.id === open.masterId)} services={services} desk={desk} onClose={() => setOpenId(null)}
        onEdit={() => { setOpenId(null); setDraft({ id: open.id, masterId: open.masterId, startMin: open.startMin, durationMin: open.durationMin, clientName: open.clientName, clientPhone: open.clientPhone ?? "", serviceIds: open.items.map((i) => i.serviceId), note: open.note ?? "" }); }} />}
    </>
  );
}

function BookingDialog({ day, draft, masters, services, clients, onClose }: { day: string; draft: Draft; masters: Master[]; services: Svc[]; clients: { name: string; phone: string | null }[]; onClose: () => void }) {
  const t = useT();
  const [d, setD] = useState(draft);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const chosen = d.serviceIds.map((id) => services.find((s) => s.id === id)).filter((s): s is Svc => !!s);
  const autoDur = Math.max(30, Math.ceil(chosen.reduce((n, s) => n + s.durationMin, 0) / 15) * 15);
  const duration = d.durationMin ?? autoDur;
  const cats = [...new Set(services.map((s) => s.category))];
  const times = Array.from({ length: (CLOSE_MIN - OPEN_MIN) / 15 }, (_, i) => OPEN_MIN + i * 15);
  const toggle = (id: string) => setD({ ...d, serviceIds: d.serviceIds.includes(id) ? d.serviceIds.filter((x) => x !== id) : [...d.serviceIds, id] });
  const submit = () => start(async () => {
    const r: Result = await saveAppointment({ id: d.id, day, startMin: d.startMin, durationMin: duration, masterId: d.masterId, clientName: d.clientName, clientPhone: d.clientPhone, serviceIds: d.serviceIds, note: d.note });
    leaveIfSignedOut(r);
    if (r.error) setError(r.error); else onClose();
  });
  return (
    <Dialog title={d.id ? t("Edit appointment") : t("New appointment")} onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="b-name">{t("Client")}</label>
          <input id="b-name" className="field" list="known-clients" autoComplete="off" autoFocus={!d.id} value={d.clientName}
            onChange={(e) => { const c = clients.find((x) => x.name === e.target.value); setD({ ...d, clientName: e.target.value, clientPhone: c?.phone ?? d.clientPhone }); }} />
          <datalist id="known-clients">{clients.map((c, i) => <option key={i} value={c.name}>{c.phone ?? ""}</option>)}</datalist>
        </div>
        <div>
          <label className="label" htmlFor="b-phone">{t("Phone")}</label>
          <input id="b-phone" className="field" type="tel" inputMode="tel" autoComplete="off" value={d.clientPhone} onChange={(e) => setD({ ...d, clientPhone: e.target.value })} />
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {cats.map((c) => (
          <div key={c}>
            <div className="eyebrow mb-1.5">{c}</div>
            <div className="flex flex-wrap gap-1.5">
              {services.filter((s) => s.category === c).map((s) => {
                const on = d.serviceIds.includes(s.id);
                return <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)}
                  className={`min-h-10 cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-[13px] font-semibold ${on ? "border-brand bg-brand text-white" : "border-line bg-surface hover:border-muted"}`}>
                  {s.name} <span className={`num font-normal ${on ? "text-white/80" : "text-muted"}`}>· {s.variablePrice ? `${t("from")} ` : ""}{mad(s.priceCents)}</span>
                </button>;
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div>
          <label className="label" htmlFor="b-master">{t("Master")}</label>
          <select id="b-master" className="field" value={d.masterId} onChange={(e) => setD({ ...d, masterId: e.target.value })}>{masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="b-time">{t("Time")}</label>
          <select id="b-time" className="field num" value={d.startMin} onChange={(e) => setD({ ...d, startMin: Number(e.target.value) })}>{times.map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="b-dur">{t("Duration (min)")}</label>
          <input id="b-dur" className="field num" type="number" min={15} max={600} step={15} value={duration} onChange={(e) => setD({ ...d, durationMin: Number(e.target.value) || null })} />
        </div>
      </div>
      <label className="label mt-3" htmlFor="b-note">{t("Note")}</label>
      <input id="b-note" className="field" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
      {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="num text-sm text-muted">{hhmm(d.startMin)} – {hhmm(d.startMin + duration)} · {mad(chosen.reduce((n, s) => n + s.priceCents, 0))} MAD</span>
        <button className="btn btn-primary" disabled={pending || !d.clientName.trim() || !d.serviceIds.length} onClick={submit}>{d.id ? t("Save") : t("Book")}</button>
      </div>
    </Dialog>
  );
}

function DetailDialog({ a, master, services, desk, onClose, onEdit }: { a: Appt; master?: Master; services: Svc[]; desk: boolean; onClose: () => void; onEdit: () => void }) {
  const t = useT();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [extra, setExtra] = useState("");
  const [confirm, setConfirm] = useState<"cancelled" | "noshow" | null>(null);
  const act = (fn: () => Promise<Result>, close = false) => start(async () => { const r = await fn(); leaveIfSignedOut(r); if (r.error) setError(r.error); else { setError(""); if (close) onClose(); } });
  const paid = !!a.ticketId;
  return (
    <Dialog title={a.clientName} onClose={onClose}>
      <p className="num text-sm text-muted">{hhmm(a.startMin)} – {hhmm(a.startMin + a.durationMin)} · {master?.name} · {paid ? t("Paid") : t(STATUS_LABEL[a.status])}</p>
      {a.clientPhone && <p className="num mt-1 text-sm">{a.clientPhone}</p>}
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
        {a.items.map((i, n) => <li key={n} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{i.name}</span><span className="num text-muted">{mad(i.priceCents)}</span></li>)}
      </ul>
      {a.note && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm">{a.note}</p>}
      {!paid && (
        <div className="mt-3 flex gap-2">
          <select aria-label={t("Add a service")} className="field" value={extra} onChange={(e) => setExtra(e.target.value)}>
            <option value="">{t("Add a service")}…</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {mad(s.priceCents)}</option>)}
          </select>
          <button className="btn" disabled={!extra || pending} onClick={() => act(async () => { const r = await addAppointmentItem(a.id, extra); setExtra(""); return r; })}>+</button>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
      {!paid && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {a.status === "booked" && <button className="btn btn-primary" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "arrived"), true)}>{t("Client arrived")}</button>}
          {a.status === "arrived" && <button className="btn btn-primary" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "done"), true)}>{t("Service finished")}</button>}
          {desk && <Link href={`/caisse?rdv=${a.id}`} className={`btn ${a.status === "done" ? "btn-primary" : ""}`}>{t("Take payment")}</Link>}
          {desk && <button className="btn" onClick={onEdit}>{t("Edit")}</button>}
          {desk && !confirm && a.status !== "done" && <button className="btn btn-danger" onClick={() => setConfirm("noshow")}>{t("No-show")}</button>}
          {desk && !confirm && <button className="btn btn-danger" onClick={() => setConfirm("cancelled")}>{t("Cancel appointment")}</button>}
          {confirm && <button className="btn col-span-2 border-crit bg-crit text-white" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, confirm), true)}>{confirm === "noshow" ? t("Confirm no-show") : t("Confirm cancellation")}</button>}
        </div>
      )}
      {paid && desk && <Link href={`/recu/${a.ticketId}`} className="btn mt-4 w-full">{t("See receipt")} #{a.ticketId}</Link>}
    </Dialog>
  );
}
