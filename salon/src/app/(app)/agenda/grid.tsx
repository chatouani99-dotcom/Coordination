"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ApptItem, ApptStatus } from "@/db/schema";
import type { Result } from "@/lib/action-kit";
import { hhmm, mad, SLOT_MIN } from "@/lib/format";
import { addAppointmentItem, moveAppointment, saveAppointment, setAppointmentStatus } from "../../actions-agenda";
import { findClients, type ClientCard } from "../../actions-caisse";
import { callAction, Dialog, leaveIfSignedOut } from "@/components/form";
import { useT } from "@/components/i18n";

type Master = { id: string; name: string; color: string };
type Svc = { id: string; category: string; name: string; priceCents: number; durationMin: number; variablePrice: boolean };
type Span = { from: number; to: number };
type Avail = { masterId: string; window: Span | null; blocks: (Span & { label: string | null })[] };
type Appt = {
  id: string; day: string; startMin: number; durationMin: number; masterId: string; clientName: string; clientPhone: string | null;
  items: ApptItem[]; status: ApptStatus; note: string | null; ticketId: number | null; online: boolean; by: string | null;
};
type Draft = { id?: string; masterId: string; startMin: number; durationMin: number | null; clientName: string; clientPhone: string; serviceIds: string[]; note: string };
export type Prefill = { clientName: string; clientPhone: string; serviceIds: string[]; masterId: string | null };

const ROW = 46; // px per 30 minutes: tall enough for a finger
const px = (min: number) => (min / SLOT_MIN) * ROW;
const STATUS_LABEL: Record<ApptStatus, string> = { booked: "Booked", arrived: "Arrived", done: "Finished", noshow: "No-show", cancelled: "Cancelled", pending: "To confirm" };
/** "FORCE:reason" means the desk may book anyway (outside hours, over a break); anything else is a plain refusal. */
const forceReason = (r: Result) => (r.error?.startsWith("FORCE:") ? r.error.slice(6) : null);

export function AgendaGrid({ day, nowMin, range, masters, appts, services, avail, desk, book, approval, prefill }: {
  day: string; nowMin: number | null; range: Span; masters: Master[]; appts: Appt[]; services: Svc[]; avail: Avail[]; desk: boolean; book: boolean; approval: boolean; prefill: Prefill | null;
}) {
  const t = useT();
  const router = useRouter();
  const blank = (masterId: string, startMin: number): Draft => ({ masterId, startMin, durationMin: null, clientName: "", clientPhone: "", serviceIds: [], note: "" });
  const nextSlot = Math.min(range.to - 60, Math.max(range.from, Math.ceil((nowMin ?? range.from) / 30) * 30));
  const [draft, setDraft] = useState<Draft | null>(() => (prefill && masters.length ? { ...blank(prefill.masterId ?? masters[0].id, nextSlot), ...prefill, masterId: prefill.masterId ?? masters[0].id } : null));
  const [openId, setOpenId] = useState<string | null>(null);
  const [moving, setMoving] = useState<Appt | null>(null);
  const [ask, setAsk] = useState<{ text: string; go: () => void } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const open = appts.find((a) => a.id === openId) ?? null;
  const busy = !!draft || !!open || !!moving;

  // The desk and the phones look at the same day: refresh quietly while nobody is typing.
  useEffect(() => {
    if (busy) return;
    const i = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 20000);
    return () => clearInterval(i);
  }, [busy, router]);

  const move = (a: Appt, masterId: string, startMin: number, force = false) => start(async () => {
    const r = await callAction(() => moveAppointment(a.id, day, startMin, masterId, force), true);
    leaveIfSignedOut(r);
    const why = forceReason(r);
    if (why) { setAsk({ text: why, go: () => { setAsk(null); move(a, masterId, startMin, true); } }); return; }
    setError(r.error ?? ""); setMoving(null);
  });

  // With a mouse an appointment can be dragged to its new place. On a touch screen dragging would fight with
  // scrolling, so the tablet uses "Move" in the appointment and then a tap on the new slot.
  const drag = useRef<{ a: Appt; x: number; y: number; on: boolean } | null>(null);
  const dragged = useRef(false);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current; if (!d) return;
      if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.on = true;
      if (d.on) setGhost({ x: e.clientX, y: e.clientY, label: d.a.clientName });
    };
    const onUp = (e: PointerEvent) => {
      const d = drag.current; drag.current = null; setGhost(null);
      if (!d?.on) return;
      // The mouse-up that ends a drag is also a click on the appointment: do not open it.
      dragged.current = true; setTimeout(() => { dragged.current = false; }, 0);
      const slot = document.elementsFromPoint(e.clientX, e.clientY).find((el) => (el as HTMLElement).dataset?.slot) as HTMLElement | undefined;
      if (slot) move(d.a, slot.dataset.master!, Number(slot.dataset.slot));
    };
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
  });

  const slots = useMemo(() => Array.from({ length: (range.to - range.from) / SLOT_MIN }, (_, i) => range.from + i * SLOT_MIN), [range.from, range.to]);
  if (!masters.length) return <p className="card p-6 text-muted">{t("No master yet. Add the team first.")}</p>;

  const tapSlot = (masterId: string, s: number) => (moving ? move(moving, masterId, s) : setDraft(blank(masterId, s)));
  return (
    <>
      {book && !moving && <button className="btn btn-primary mb-3" onClick={() => setDraft(blank(masters[0].id, nextSlot))}>+ {t("New appointment")}</button>}
      {moving && (
        <div className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white">
          <span className="flex-1">{t("Tap the new time for {name}", { name: moving.clientName })}</span>
          <button className="btn btn-sm" onClick={() => setMoving(null)}>{t("Cancel")}</button>
        </div>
      )}
      {error && <p role="alert" className="mb-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
      <div className={`card overflow-x-auto ${pending ? "opacity-70" : ""}`}>
        <div className="flex" style={{ minWidth: 56 + masters.length * 150 }}>
          <div className="w-14 shrink-0 border-r border-line">
            <div className="h-10 border-b border-line" />
            {slots.map((m) => <div key={m} className="num pr-1.5 text-right text-[11.5px] text-muted" style={{ height: ROW }}>{m % 60 === 0 ? hhmm(m) : ""}</div>)}
          </div>
          {masters.map((m) => {
            const av = avail.find((x) => x.masterId === m.id);
            // Everything outside her working hours, then her breaks, drawn as shaded bands behind the slots.
            const shaded: (Span & { label: string | null })[] = !av?.window ? [{ ...range, label: t("Day off") }]
              : [{ from: range.from, to: av.window.from, label: null }, { from: av.window.to, to: range.to, label: null }, ...av.blocks]
                .map((b) => ({ ...b, from: Math.max(b.from, range.from), to: Math.min(b.to, range.to) })).filter((b) => b.to > b.from);
            return (
              <div key={m.id} className="min-w-0 flex-1 border-r border-line last:border-r-0">
                <div className="flex h-10 items-center justify-center gap-2 border-b border-line text-sm font-bold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}
                </div>
                <div className="relative" style={{ height: px(range.to - range.from) }}>
                  {shaded.map((b, i) => (
                    <div key={i} className="pointer-events-none absolute inset-x-0 overflow-hidden bg-sunk px-2 pt-1 text-[11.5px] text-muted" style={{ top: px(b.from - range.from), height: px(b.to - b.from) }}>{b.label}</div>
                  ))}
                  {slots.map((s) => book
                    ? <button key={s} data-slot={s} data-master={m.id} aria-label={`${m.name} ${hhmm(s)}`} onClick={() => tapSlot(m.id, s)}
                        className={`absolute inset-x-0 cursor-pointer border-line hover:bg-brand-soft/70 ${s % 60 === 0 ? "border-t" : "border-t border-dashed"}`} style={{ top: px(s - range.from), height: ROW }} />
                    : <div key={s} className={`absolute inset-x-0 border-line ${s % 60 === 0 ? "border-t" : "border-t border-dashed"}`} style={{ top: px(s - range.from), height: ROW }} />)}
                  {nowMin !== null && nowMin >= range.from && nowMin <= range.to && <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-crit" style={{ top: px(nowMin - range.from) }} />}
                  {appts.filter((a) => a.masterId === m.id).map((a) => {
                    const faded = a.status === "done" || a.status === "noshow";
                    const movable = desk && !a.ticketId && a.status !== "done";
                    return (
                      <button key={a.id} onClick={() => { if (!moving && !dragged.current) setOpenId(a.id); }}
                        onPointerDown={(e) => { if (movable && e.pointerType === "mouse" && e.button === 0) drag.current = { a, x: e.clientX, y: e.clientY, on: false }; }}
                        className={`absolute inset-x-1 z-[5] flex cursor-pointer flex-col items-stretch justify-start overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-[12.5px] leading-tight shadow-sm ${faded ? "opacity-60" : ""} ${a.status === "pending" ? "outline-2 outline-dashed outline-warn" : ""} ${moving?.id === a.id ? "opacity-40" : ""} ${moving && moving.id !== a.id ? "pointer-events-none" : ""}`}
                        style={{ top: px(a.startMin - range.from) + 1, height: Math.max(px(a.durationMin) - 2, 28), borderColor: m.color, background: a.status === "arrived" ? `${m.color}55` : `${m.color}22` }}>
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="truncate font-bold">{a.clientName}</span>
                          <span className="num shrink-0 text-[11px] text-muted">{hhmm(a.startMin)}</span>
                        </div>
                        <div className="truncate text-muted">{a.items.map((i) => i.name).join(" + ")}</div>
                        <span className="mt-0.5 flex flex-wrap gap-1">
                          {a.status !== "booked" && <span className={`pill !px-1.5 !py-0 ${a.status === "arrived" ? "bg-ok-soft text-ok" : a.status === "noshow" ? "bg-crit-soft text-crit" : a.status === "pending" ? "bg-warn-soft text-warn" : "bg-sunk text-muted"}`}>{a.ticketId ? `✓ ${t("Paid")}` : t(STATUS_LABEL[a.status])}</span>}
                          {a.online && <span className="pill bg-surface !px-1.5 !py-0 text-muted">{t("online")}</span>}
                          {a.by && <span className="pill bg-surface !px-1.5 !py-0 text-muted">+ {a.by}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {ghost && <div className="pointer-events-none fixed z-50 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white shadow-lg" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>{ghost.label}</div>}
      {draft && <BookingDialog day={day} draft={draft} range={range} masters={masters} services={services} approval={approval} onClose={() => setDraft(null)} />}
      {open && <DetailDialog a={open} master={masters.find((m) => m.id === open.masterId)} services={services} desk={desk} onClose={() => setOpenId(null)}
        onMove={() => { setOpenId(null); setError(""); setMoving(open); }}
        onEdit={() => { setOpenId(null); setDraft({ id: open.id, masterId: open.masterId, startMin: open.startMin, durationMin: open.durationMin, clientName: open.clientName, clientPhone: open.clientPhone ?? "", serviceIds: open.items.map((i) => i.serviceId), note: open.note ?? "" }); }} />}
      {ask && (
        <Dialog title={t("Book anyway?")} onClose={() => setAsk(null)}>
          <p className="text-sm">{t(ask.text)}</p>
          <div className="mt-4 flex gap-2"><button className="btn btn-primary flex-1" onClick={ask.go}>{t("Book anyway")}</button><button className="btn flex-1" onClick={() => setAsk(null)}>{t("Cancel")}</button></div>
        </Dialog>
      )}
    </>
  );
}

function BookingDialog({ day, draft, range, masters, services, approval, onClose }: { day: string; draft: Draft; range: Span; masters: Master[]; services: Svc[]; approval: boolean; onClose: () => void }) {
  const t = useT();
  const [d, setD] = useState(draft);
  const [error, setError] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const [found, setFound] = useState<ClientCard[]>([]);
  const [pending, start] = useTransition();
  const chosen = d.serviceIds.map((id) => services.find((s) => s.id === id)).filter((s): s is Svc => !!s);
  const autoDur = Math.max(30, Math.ceil(chosen.reduce((n, s) => n + s.durationMin, 0) / 15) * 15);
  const duration = d.durationMin ?? autoDur;
  const cats = [...new Set(services.map((s) => s.category))];
  const times = Array.from({ length: (range.to - range.from) / 15 }, (_, i) => range.from + i * 15);
  const toggle = (id: string) => setD({ ...d, serviceIds: d.serviceIds.includes(id) ? d.serviceIds.filter((x) => x !== id) : [...d.serviceIds, id] });

  // Suggestions while typing the name or the number: pick the client, or rebook her last visit in one tap.
  const q = d.clientName.trim().length >= 2 ? d.clientName : d.clientPhone;
  useEffect(() => {
    if (d.id || q.trim().length < 2) { setFound([]); return; }
    let live = true;
    const id = setTimeout(async () => { const r = await findClients(q).catch(() => []); if (live) setFound(r); }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q, d.id]);
  const exact = found.some((c) => c.name === d.clientName && (c.phone ?? "") === d.clientPhone);
  const pick = (c: ClientCard, rebook: boolean) => {
    const ids = rebook && c.last ? c.last.serviceIds.filter((id) => services.some((s) => s.id === id)) : d.serviceIds;
    const m = rebook && c.last && masters.some((x) => x.id === c.last!.masterId) ? c.last.masterId : d.masterId;
    setD({ ...d, clientName: c.name, clientPhone: c.phone ?? "", serviceIds: ids, masterId: m, durationMin: null }); setFound([]);
  };
  const submit = (force = false) => start(async () => {
    const r = await callAction(() => saveAppointment({ id: d.id, day, startMin: d.startMin, durationMin: duration, masterId: d.masterId, clientName: d.clientName, clientPhone: d.clientPhone, serviceIds: d.serviceIds, note: d.note, force }), true);
    leaveIfSignedOut(r);
    const f = forceReason(r);
    if (f) { setWhy(f); setError(""); return; }
    if (r.error) { setError(r.error); setWhy(null); } else onClose();
  });
  return (
    <Dialog title={d.id ? t("Edit appointment") : t("New appointment")} onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="b-name">{t("Client")}</label>
          <input id="b-name" className="field" autoComplete="off" autoFocus={!d.id && !d.clientName} value={d.clientName} onChange={(e) => setD({ ...d, clientName: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="b-phone">{t("Phone")}</label>
          <input id="b-phone" className="field" type="tel" inputMode="tel" autoComplete="off" value={d.clientPhone} onChange={(e) => setD({ ...d, clientPhone: e.target.value })} />
        </div>
      </div>
      {found.length > 0 && !exact && (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line" aria-label={t("Clients")}>
          {found.slice(0, 4).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => pick(c, false)}>
                <span className="font-semibold">{c.name}</span> <span className="num text-muted">{c.phone}</span>
                {c.notes && <span className="block truncate text-[12.5px] text-warn">{c.notes}</span>}
              </button>
              {c.last && <button type="button" className="btn btn-sm" onClick={() => pick(c, true)}>↻ {c.last.names.join(" + ")}</button>}
            </li>
          ))}
        </ul>
      )}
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
      {approval && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm">{t("The desk will confirm this booking.")}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
      {why && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
          <span className="flex-1">{t(why)}</span><button className="btn btn-sm" disabled={pending} onClick={() => submit(true)}>{t("Book anyway")}</button>
        </div>
      )}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="num text-sm text-muted">{hhmm(d.startMin)} – {hhmm(d.startMin + duration)} · {mad(chosen.reduce((n, s) => n + s.priceCents, 0))} MAD</span>
        <button className="btn btn-primary" disabled={pending || !d.clientName.trim() || !d.serviceIds.length} onClick={() => submit(false)}>{d.id ? t("Save") : t("Book")}</button>
      </div>
    </Dialog>
  );
}

function DetailDialog({ a, master, services, desk, onClose, onEdit, onMove }: { a: Appt; master?: Master; services: Svc[]; desk: boolean; onClose: () => void; onEdit: () => void; onMove: () => void }) {
  const t = useT();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [extra, setExtra] = useState("");
  const [confirm, setConfirm] = useState<"cancelled" | "noshow" | null>(null);
  const act = (fn: () => Promise<Result>, close = false) => start(async () => { const r = await callAction(fn); leaveIfSignedOut(r); if (r.error) setError(r.error); else { setError(""); if (close) onClose(); } });
  const paid = !!a.ticketId, waiting = a.status === "pending";
  return (
    <Dialog title={a.clientName} onClose={onClose}>
      <p className="num text-sm text-muted">{hhmm(a.startMin)} – {hhmm(a.startMin + a.durationMin)} · {master?.name} · {paid ? t("Paid") : t(STATUS_LABEL[a.status])}{a.online ? ` · ${t("online")}` : ""}{a.by ? ` · ${t("Added by {name}", { name: a.by })}` : ""}</p>
      {a.clientPhone && <p className="num mt-1 text-sm">{a.clientPhone}</p>}
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
        {a.items.map((i, n) => <li key={n} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{i.name}</span><span className="num text-muted">{mad(i.priceCents)}</span></li>)}
      </ul>
      {a.note && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm">{a.note}</p>}
      {!paid && !waiting && (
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
          {waiting && desk && <button className="btn btn-primary col-span-2" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "booked"), true)}>{t("Confirm")}</button>}
          {a.status === "booked" && <button className="btn btn-primary" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "arrived"), true)}>{t("Client arrived")}</button>}
          {a.status === "arrived" && <button className="btn btn-primary" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "done"), true)}>{t("Service finished")}</button>}
          {desk && !waiting && <Link href={`/caisse?rdv=${a.id}`} className={`btn ${a.status === "done" ? "btn-primary" : ""}`}>{t("Take payment")}</Link>}
          {desk && a.status !== "done" && <button className="btn" onClick={onMove}>{t("Move")}</button>}
          {desk && <button className="btn" onClick={onEdit}>{t("Edit")}</button>}
          {desk && !confirm && a.status !== "done" && !waiting && <button className="btn btn-danger" onClick={() => setConfirm("noshow")}>{t("No-show")}</button>}
          {desk && !confirm && <button className="btn btn-danger" onClick={() => setConfirm("cancelled")}>{t("Cancel appointment")}</button>}
          {confirm && <button className="btn col-span-2 border-crit bg-crit text-white" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, confirm), true)}>{confirm === "noshow" ? t("Confirm no-show") : t("Confirm cancellation")}</button>}
        </div>
      )}
      {paid && desk && <Link href={`/recu?id=${a.ticketId}`} className="btn mt-4 w-full">{t("See receipt")} #{a.ticketId}</Link>}
    </Dialog>
  );
}
