import Link from "next/link";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appointments, packages, products, services, staff } from "@/db/schema";
import { requireDesk } from "@/lib/auth";
import { openSession } from "@/lib/cash";
import { hhmm, salonDay } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { isAdmin } from "@/lib/policy";
import { getSettings } from "@/lib/settings";
import { TicketBuilder } from "./ticket";

export default async function Caisse({ searchParams }: { searchParams: Promise<{ rdv?: string }> }) {
  const me = await requireDesk();
  const t = tr(me.locale);
  const rdv = (await searchParams).rdv;
  const s = await getSettings();
  const team = await db.select({ id: staff.id, name: staff.name, role: staff.role, color: staff.color, commissionPct: staff.commissionPct }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt), asc(staff.name));
  const svc = await db.select().from(services).where(eq(services.active, true)).orderBy(asc(services.sort));
  const prods = await db.select().from(products).where(and(eq(products.active, true), eq(products.forSale, true))).orderBy(asc(products.category), asc(products.name));
  const pkgs = await db.select().from(packages).where(eq(packages.active, true)).orderBy(asc(packages.name));
  const [appt] = rdv ? await db.select().from(appointments).where(and(eq(appointments.id, rdv), isNull(appointments.ticketId))).limit(1) : [];
  const waiting = await db.select().from(appointments)
    .where(and(eq(appointments.day, salonDay()), isNull(appointments.ticketId), inArray(appointments.status, ["arrived", "done"]))).orderBy(asc(appointments.startMin));
  const session = await openSession();

  return (
    <>
      {!session && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">{t("The cash drawer is not open.")} <Link href="/journee" className="underline">{t("Open it")}</Link></p>}
      {waiting.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{t("Waiting to pay")}</span>
          {waiting.map((a) => (
            <Link key={a.id} href={`/caisse?rdv=${a.id}`} className={`btn btn-sm ${a.id === appt?.id ? "btn-primary" : ""}`}>
              <span className="num">{hhmm(a.startMin)}</span> {a.clientName} · {team.find((m) => m.id === a.masterId)?.name}
            </Link>
          ))}
        </div>
      )}
      <TicketBuilder key={appt?.id ?? "new"} admin={isAdmin(me.role)} drawerOpen={!!session}
        rules={{ methods: s.payments.methods, currencies: s.currencies, discountLimitPct: s.discountLimitPct, loyalty: s.loyalty }}
        services={svc.map((x) => ({ id: x.id, category: x.category, name: x.name, priceCents: x.priceCents, variablePrice: x.variablePrice }))}
        products={prods.map((p) => ({ id: p.id, category: p.category, name: p.name, priceCents: p.priceCents, qty: p.qty }))}
        packages={pkgs.map((p) => ({ id: p.id, name: p.name, sessions: p.sessions, priceCents: p.priceCents, service: svc.find((x) => x.id === p.serviceId)?.name ?? "" }))}
        masters={team.filter((m) => m.role === "master")} team={team.map((m) => ({ id: m.id, name: m.name }))} admins={team.filter((m) => isAdmin(m.role)).map((m) => ({ id: m.id, name: m.name }))}
        appt={appt ? { id: appt.id, clientName: appt.clientName, clientPhone: appt.clientPhone ?? "", masterId: appt.masterId, serviceIds: appt.items.map((i) => i.serviceId) } : null} />
    </>
  );
}
