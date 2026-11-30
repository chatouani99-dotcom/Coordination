import Link from "next/link";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { appointments, clients, services, staff } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { addDays, dayLabel, isDay, salonDay, salonMinutes } from "@/lib/format";
import { INTL, tr } from "@/lib/i18n";
import { isDesk } from "@/lib/policy";
import { AgendaGrid } from "./grid";

export default async function Agenda({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const me = await requireStaff();
  const t = tr(me.locale);
  const today = salonDay();
  const q = (await searchParams).d;
  const day = isDay(q) ? q : today;
  const desk = isDesk(me.role);

  const masters = (await db.select({ id: staff.id, name: staff.name, color: staff.color }).from(staff)
    .where(and(eq(staff.role, "master"), eq(staff.active, true))).orderBy(asc(staff.createdAt), asc(staff.name)))
    .filter((m) => desk || m.id === me.id);
  const appts = (await db.select().from(appointments).where(and(eq(appointments.day, day), ne(appointments.status, "cancelled"))).orderBy(asc(appointments.startMin)))
    // A master sees her own column only, and never the clients' phone numbers.
    .filter((a) => desk || a.masterId === me.id)
    .map((a) => ({ ...a, clientPhone: desk ? a.clientPhone : null, createdAt: undefined }));
  const svc = await db.select({ id: services.id, category: services.category, name: services.name, priceCents: services.priceCents, durationMin: services.durationMin, variablePrice: services.variablePrice })
    .from(services).where(eq(services.active, true)).orderBy(asc(services.sort));
  const known = desk ? await db.select({ name: clients.name, phone: clients.phone }).from(clients).orderBy(asc(clients.name)).limit(2000) : [];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto capitalize">{dayLabel(day, INTL[me.locale])}</h1>
        <Link href={`/agenda?d=${addDays(day, -1)}`} className="btn btn-sm" aria-label={t("Previous day")}>←</Link>
        <Link href="/agenda" className={`btn btn-sm ${day === today ? "btn-primary" : ""}`}>{t("Today")}</Link>
        <Link href={`/agenda?d=${addDays(day, 1)}`} className="btn btn-sm" aria-label={t("Next day")}>→</Link>
        <form action="/agenda" className="contents"><input type="date" name="d" defaultValue={day} aria-label={t("Date")} className="field !min-h-9 !w-auto !py-1 text-sm" /><button className="btn btn-sm">{t("Go")}</button></form>
      </div>
      <AgendaGrid day={day} nowMin={day === today ? salonMinutes() : null} masters={masters} appts={appts} services={svc} clients={known} desk={desk} />
    </>
  );
}
