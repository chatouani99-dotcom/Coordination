"use client";
import { useEffect, useState, useTransition } from "react";
import { hhmm, mad } from "@/lib/format";
import { tr, type Locale } from "@/lib/i18n";
import { publicBook, publicSlots } from "../actions-public";
import { callAction } from "@/components/form";

type Svc = { id: string; category: string; name: string; priceCents: number; durationMin: number; variablePrice: boolean };
type Slot = { startMin: number; masterIds: string[] };
const INTL: Record<string, string> = { fr: "fr-FR", en: "en-GB" };

export function BookingFlow({ open, needsConfirmation, services, masters, days, salon }: {
  open: boolean; needsConfirmation: boolean; services: Svc[]; masters: { id: string; name: string }[]; days: string[];
  salon: { name: string; phone: string; whatsapp: string | null };
}) {
  const [locale, setLocale] = useState<Locale>("fr");
  const t = tr(locale);
  const [picked, setPicked] = useState<string[]>([]);
  const [master, setMaster] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", note: "", website: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState<"booked" | "pending" | null>(null);
  const [pending, start] = useTransition();

  const chosen = picked.map((id) => services.find((s) => s.id === id)).filter((s): s is Svc => !!s);
  const total = chosen.reduce((n, s) => n + s.priceCents, 0), minutes = chosen.reduce((n, s) => n + s.durationMin, 0);
  const key = `${day}|${master}|${picked.join(",")}`;
  useEffect(() => {
    setTime(null); setSlots(null);
    if (!day || !picked.length) return;
    let live = true;
    publicSlots(day, picked, master).catch(() => ({ error: "Connection problem. Check the internet and try again." } as { error?: string; times?: Slot[] })).then((r) => { if (!live) return; if (r.error) { setError(r.error); setSlots([]); } else { setError(""); setSlots(r.times ?? []); } });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayName = (d: string, long = false) => new Intl.DateTimeFormat(INTL[locale] ?? "fr-FR", { timeZone: "UTC", weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short" }).format(new Date(`${d}T12:00:00Z`));
  const submit = () => start(async () => {
    const r = await callAction(() => publicBook({ day: day!, startMin: time!, serviceIds: picked, masterId: master, ...form }), true);
    if (r.error) { setError(r.error); if (r.error.startsWith("This time")) { setTime(null); setSlots((s) => s?.filter((x) => x.startMin !== time) ?? null); } }
    else setDone(r.status ?? "pending");
  });

  const lang = (
    <div className="mb-4 flex justify-center gap-1.5">
      {(["fr", "en"] as const).map((l) => <button key={l} onClick={() => setLocale(l)} aria-pressed={locale === l} className={`btn btn-sm ${locale === l ? "btn-primary" : ""}`}>{l === "fr" ? "Français" : "English"}</button>)}
    </div>
  );
  if (!open) return (<>{lang}<p className="card p-6 text-center">{t("Online booking is closed.")}{salon.phone ? <><br /><span className="num mt-2 block font-semibold">{salon.phone}</span></> : null}</p></>);
  if (done) return (
    <div className="card p-6 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ok-soft text-2xl text-ok">✓</div>
      <h1 className="h1">{done === "booked" ? t("Your appointment is booked.") : t("Your request is sent.")}</h1>
      <p className="mt-2 capitalize">{dayName(day!, true)} · <strong className="num">{hhmm(time!)}</strong></p>
      <p className="mt-1 text-sm text-muted">{chosen.map((s) => s.name).join(" + ")}</p>
      {done === "pending" && <p className="mt-3 text-sm">{t("The salon will confirm it by WhatsApp or phone.")}</p>}
      {salon.whatsapp && <a href={salon.whatsapp} target="_blank" rel="noreferrer" className="btn btn-primary mt-4">{t("Message the salon on WhatsApp")}</a>}
    </div>
  );
  const cats = [...new Set(services.map((s) => s.category))];
  const step = "eyebrow mb-2 flex items-center gap-2";
  const num = (n: number) => <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] text-white">{n}</span>;
  return (
    <div className="space-y-6">
      {lang}
      <section>
        <h2 className={step}>{num(1)}{t("Choose your services")}</h2>
        <div className="space-y-3">
          {cats.map((c) => (
            <div key={c}>
              <div className="mb-1 text-[13px] font-semibold text-muted">{c}</div>
              <div className="space-y-1.5">
                {services.filter((s) => s.category === c).map((s) => {
                  const on = picked.includes(s.id);
                  return (
                    <button key={s.id} aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])}
                      className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm ${on ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}>
                      <span className="font-semibold">{on ? "✓ " : ""}{s.name}</span>
                      <span className="num shrink-0 text-muted">{s.variablePrice ? `${t("from")} ` : ""}{mad(s.priceCents)} MAD</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {picked.length > 0 && (
        <section>
          <h2 className={step}>{num(2)}{t("With whom?")}</h2>
          <div className="flex flex-wrap gap-2">
            <button aria-pressed={master === null} onClick={() => setMaster(null)} className={`btn ${master === null ? "btn-primary" : ""}`}>{t("No preference")}</button>
            {masters.map((m) => <button key={m.id} aria-pressed={master === m.id} onClick={() => setMaster(m.id)} className={`btn ${master === m.id ? "btn-primary" : ""}`}>{m.name}</button>)}
          </div>
        </section>
      )}

      {picked.length > 0 && (
        <section>
          <h2 className={step}>{num(3)}{t("Which day?")}</h2>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {days.map((d) => <button key={d} aria-pressed={day === d} onClick={() => setDay(d)} className={`btn shrink-0 !px-3 capitalize ${day === d ? "btn-primary" : ""}`}>{dayName(d)}</button>)}
          </div>
          {day && (
            <div className="mt-3">
              {slots === null && <p className="text-sm text-muted">…</p>}
              {slots?.length === 0 && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm">{t("No free time that day. Try another day.")}</p>}
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {slots?.map((s) => <button key={s.startMin} aria-pressed={time === s.startMin} onClick={() => { setTime(s.startMin); setError(""); }} className={`btn num !px-0 ${time === s.startMin ? "btn-primary" : ""}`}>{hhmm(s.startMin)}</button>)}
              </div>
            </div>
          )}
        </section>
      )}

      {time !== null && day && (
        <section>
          <h2 className={step}>{num(4)}{t("Your details")}</h2>
          <div className="card space-y-3 p-4">
            <p className="text-sm capitalize"><strong>{dayName(day, true)} · <span className="num">{hhmm(time)}</span></strong><br /><span className="text-muted normal-case">{chosen.map((s) => s.name).join(" + ")} · {minutes} min · <span className="num">{mad(total)} MAD</span></span></p>
            <div><label className="label" htmlFor="r-name">{t("Your name")}</label><input id="r-name" className="field" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="label" htmlFor="r-phone">{t("Your phone (WhatsApp)")}</label><input id="r-phone" className="field num" type="tel" inputMode="tel" autoComplete="tel" placeholder="06…" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="label" htmlFor="r-note">{t("A word for the salon (optional)")}</label><input id="r-note" className="field" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
            {/* Not for people: hidden from sight and from keyboards. A robot that fills every field gives itself away. */}
            <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            {error && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
            <button className="btn btn-primary h-13 w-full text-base" disabled={pending || form.name.trim().length < 2 || form.phone.replace(/\D/g, "").length < 9} onClick={submit}>{pending ? "…" : needsConfirmation ? t("Send my request") : t("Book")}</button>
            <p className="text-[12.5px] text-muted">{t("Payment is made at the salon. Your number is only used for this appointment.")}</p>
          </div>
        </section>
      )}
      {error && time === null && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
    </div>
  );
}
