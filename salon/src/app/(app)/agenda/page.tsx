import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { appointments, clients, services, staff } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { addDays, dayLabel, hhmm, isDay, salonDay, salonMinutes } from "@/lib/format";
import { INTL, tr } from "@/lib/i18n";
import { isDesk } from "@/lib/policy";
import { dayPicture } from "@/lib/schedule";
import { agendaRange, getSettings } from "@/lib/settings";
import { confirmText, declineText, reminderText, waLink } from "@/lib/whatsapp";
import { hoursOn, weekdayOf } from "@/lib/availability";
import { AgendaGrid, type Prefill } from "./grid";
import { Requests } from "./requests";

// "VELOURS DE MOSCOU" as it reads in a sentence: "Velours de Moscou".
const title = (s: string) => s.toLowerCase().split(" ").map((w, i) => (i > 0 && ["de", "du", "des", "la", "le", "et", "&"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

export default async function Agenda({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; rebook?: string }> }) {
  const me = await requireStaff();
  const t = tr(me.locale);
  const today = salonDay();
  const sp = await searchParams;
  const day = isDay(sp.d) ? sp.d : today;
  const week = sp.v === "week";
  const desk = isDesk(me.role);
  const s = await getSettings();
  const range = agendaRange(s.hours, s.openDays);
  const salon = title(s.salon.name);

  // A master may add appointments in her own column when the salon allows it (Settings).
  const canBook = desk || (me.role === "master" && s.booking.masters !== "off");
  const team = new Map((await db.select({ id: staff.id, name: staff.name, role: staff.role }).from(staff)).map((x) => [x.id, x]));
  const addedBy = (id: string | null) => { const x = id ? team.get(id) : undefined; return x?.role === "master" ? x.name : null; };
  const masters = (await db.select({ id: staff.id, name: staff.name, color: staff.color }).from(staff)
    .where(and(eq(staff.role, "master"), eq(staff.active, true))).orderBy(asc(staff.createdAt), asc(staff.name)))
    .filter((m) => desk || m.id === me.id);
  const nav = (base: string) => (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <h1 className="h1 mr-auto capitalize">{week ? `${t("Week of")} ${dayLabel(mondayOf(day), INTL[me.locale])}` : dayLabel(day, INTL[me.locale])}</h1>
      <div className="flex rounded-lg border border-line bg-surface p-0.5">
        <Link href={`/agenda?d=${day}`} className={`inline-flex min-h-9 items-center rounded-md px-3 text-sm font-semibold ${week ? "text-muted" : "bg-brand text-white"}`}>{t("Day")}</Link>
        <Link href={`/agenda?v=week&d=${day}`} className={`inline-flex min-h-9 items-center rounded-md px-3 text-sm font-semibold ${week ? "bg-brand text-white" : "text-muted"}`}>{t("Week")}</Link>
      </div>
      <Link href={`${base}d=${addDays(day, week ? -7 : -1)}`} className="btn btn-sm" aria-label={t("Previous day")}>←</Link>
      <Link href={week ? "/agenda?v=week" : "/agenda"} className={`btn btn-sm ${day === today ? "btn-primary" : ""}`}>{t("Today")}</Link>
      <Link href={`${base}d=${addDays(day, week ? 7 : 1)}`} className="btn btn-sm" aria-label={t("Next day")}>→</Link>
      <form action="/agenda" className="contents">{week && <input type="hidden" name="v" value="week" />}<input type="date" name="d" defaultValue={day} aria-label={t("Date")} className="field !min-h-9 !w-auto !py-1 text-sm" /><button className="btn btn-sm">{t("Go")}</button></form>
    </div>
  );

  if (week) {
    const from = mondayOf(day), days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    const rows = (await db.select().from(appointments).where(and(gte(appointments.day, from), lte(appointments.day, days[6]), ne(appointments.status, "cancelled")))
      .orderBy(asc(appointments.day), asc(appointments.startMin))).filter((a) => desk || a.masterId === me.id);
    return (
      <>
        {nav("/agenda?v=week&")}
        <div className="card overflow-x-auto">
          <div className="grid min-w-[840px] grid-cols-7 divide-x divide-line">
            {days.map((d) => {
              const mine = rows.filter((a) => a.day === d), closed = hoursOn(d, s.hours, s.openDays).closed;
              return (
                <div key={d} className={`min-h-64 ${closed ? "bg-sunk" : ""}`}>
                  <Link href={`/agenda?d=${d}`} className={`flex items-baseline justify-between gap-1 border-b border-line px-2 py-2 text-sm font-bold capitalize hover:bg-brand-soft ${d === today ? "text-brand" : ""}`}>
                    <span>{new Intl.DateTimeFormat(INTL[me.locale], { timeZone: "UTC", weekday: "short", day: "numeric" }).format(new Date(`${d}T12:00:00Z`))}</span>
                    <span className="num text-xs font-normal text-muted">{mine.length || ""}</span>
                  </Link>
                  <ul className="space-y-1 p-1.5">
                    {mine.map((a) => { const m = masters.find((x) => x.id === a.masterId); return (
                      <li key={a.id} className={`rounded-md border-l-4 px-1.5 py-1 text-[12px] leading-tight ${a.status === "noshow" ? "opacity-50" : ""}`} style={{ borderColor: m?.color, background: `${m?.color ?? "#999999"}22` }}>
                        <div className="num font-bold">{hhmm(a.startMin)} <span className="font-normal text-muted">{m?.name}</span></div>
                        <div className="truncate">{a.clientName}{a.status === "pending" ? " ?" : ""}</div>
                      </li>); })}
                    {closed && <li className="px-1 py-2 text-xs text-muted">{t("Closed")}</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  const appts = (await db.select().from(appointments).where(and(eq(appointments.day, day), ne(appointments.status, "cancelled"))).orderBy(asc(appointments.startMin)))
    // A master sees her own column only, and never the clients' phone numbers.
    .filter((a) => desk || a.masterId === me.id)
    .map((a) => ({ id: a.id, day: a.day, startMin: a.startMin, durationMin: a.durationMin, masterId: a.masterId, clientName: a.clientName, clientPhone: desk ? a.clientPhone : null, items: a.items, status: a.status, note: a.note, ticketId: a.ticketId, online: a.source === "online", by: addedBy(a.createdBy) }));
  const svc = await db.select({ id: services.id, category: services.category, name: services.name, priceCents: services.priceCents, durationMin: services.durationMin, variablePrice: services.variablePrice })
    .from(services).where(eq(services.active, true)).orderBy(asc(services.sort));
  const pics = await dayPicture(db, day, s.hours, masters.map((m) => m.id), s.openDays);
  const avail = masters.map((m) => { const p = pics.get(m.id)!; return { masterId: m.id, window: p.window, blocks: p.blocks }; });

  // The desk's to-do list: online requests waiting for an answer, and tomorrow's clients to remind.
  const pending = desk ? await db.select().from(appointments).where(and(eq(appointments.status, "pending"), gte(appointments.day, today))).orderBy(asc(appointments.day), asc(appointments.startMin)) : [];
  const tomorrow = addDays(today, 1);
  const toRemind = desk && day === today ? await db.select().from(appointments).where(and(eq(appointments.day, tomorrow), eq(appointments.status, "booked"), isNull(appointments.remindedAt))).orderBy(asc(appointments.startMin)) : [];
  const name = (id: string) => masters.find((m) => m.id === id)?.name ?? "";

  let prefill: Prefill | null = null;
  if (desk && sp.rebook) {
    const [c] = await db.select().from(clients).where(eq(clients.id, sp.rebook));
    if (c) {
      const [last] = await db.select().from(appointments).where(and(eq(appointments.clientId, c.id), inArray(appointments.status, ["done", "arrived", "booked"]))).orderBy(desc(appointments.day)).limit(1);
      prefill = { clientName: c.name, clientPhone: c.phone ?? "", serviceIds: (last?.items ?? []).map((i) => i.serviceId).filter((id) => svc.some((x) => x.id === id)), masterId: last && masters.some((m) => m.id === last.masterId) ? last.masterId : null };
    }
  }

  return (
    <>
      {nav("/agenda?")}
      {desk && (pending.length > 0 || toRemind.length > 0) && (
        <Requests
          pending={pending.map((a) => ({ id: a.id, label: `${dayLabel(a.day, INTL[me.locale])} ${hhmm(a.startMin)} · ${a.clientName} · ${name(a.masterId)}`, by: addedBy(a.createdBy), detail: a.items.map((i) => i.name).join(" + "), phone: a.clientPhone,
            confirm: waLink(a.clientPhone, confirmText(salon, a.clientName, a.day, a.startMin, s.salon.mapUrl)), decline: waLink(a.clientPhone, declineText(salon, a.clientName, a.day, a.startMin)) }))}
          reminders={toRemind.map((a) => ({ id: a.id, label: `${hhmm(a.startMin)} · ${a.clientName} · ${name(a.masterId)}`, link: waLink(a.clientPhone, reminderText(salon, a.day, a.startMin, s.salon.mapUrl)) }))} />
      )}
      <AgendaGrid key={day} day={day} nowMin={day === today ? salonMinutes() : null} range={range} masters={masters} appts={appts} services={svc} avail={avail} desk={desk} book={canBook} approval={!desk && s.booking.masters === "approval"} prefill={prefill} />
    </>
  );
}

/** Monday of the week containing `day`. */
function mondayOf(day: string) { return addDays(day, -((weekdayOf(day) + 6) % 7)); }
