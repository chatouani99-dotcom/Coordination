import "server-only";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { appointments, cashMovements, clientPackages, clients, payments, staff, ticketLines, tickets, tips, vouchers } from "@/db/schema";
import { addDays, salonDay } from "./format";
import { commissionBase, isRevenue, netByLine } from "./money";

/** Everything the dashboard, the pay sheet and the Excel export show for a period, computed once and the same way. */
export async function periodReport(from: string, to: string) {
  const all = await db.select().from(tickets).where(and(gte(tickets.day, from), lte(tickets.day, to))).orderBy(asc(tickets.id));
  const paid = all.filter((t) => t.status === "paid");
  const ids = paid.map((t) => t.id);
  const lines = ids.length ? await db.select().from(ticketLines).where(inArray(ticketLines.ticketId, ids)) : [];
  const pays = ids.length ? await db.select().from(payments).where(inArray(payments.ticketId, ids)) : [];
  const tipRows = ids.length ? await db.select().from(tips).where(inArray(tips.ticketId, ids)) : [];
  const team = await db.select({ id: staff.id, name: staff.name, role: staff.role, color: staff.color, commissionPct: staff.commissionPct }).from(staff).orderBy(asc(staff.createdAt), asc(staff.name));
  const nets = netByLine(paid, lines);
  const net = (l: { id: string }) => nets.get(l.id) ?? 0;
  const bases = commissionBase(paid, lines, nets);
  const base = (l: { id: string }) => bases.get(l.id) ?? 0;
  const kindOf = new Map(paid.map((t) => [t.id, t.kind]));
  const dayOf = new Map(paid.map((t) => [t.id, t.day]));
  const rev = lines.filter(isRevenue);

  const revenue = rev.reduce((n, l) => n + net(l), 0);
  const byMethod: Record<string, number> = {};
  for (const p of pays) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amountCents;
  // Tips are money received too, by the method they were paid with.
  for (const x of tipRows) byMethod[x.method] = (byMethod[x.method] ?? 0) + x.amountCents;
  const collected = (byMethod.cash ?? 0) + (byMethod.card ?? 0) + (byMethod.transfer ?? 0);

  const days: { day: string; revenue: number; tickets: number }[] = [];
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push({ day: d, revenue: 0, tickets: 0 });
  const idx = new Map(days.map((d, i) => [d.day, i]));
  for (const t of paid) { const i = idx.get(t.day); if (i !== undefined) days[i].tickets++; }
  for (const l of rev) { const i = idx.get(dayOf.get(l.ticketId)!); if (i !== undefined) days[i].revenue += net(l); }

  // Everyone with something to be paid: masters for their work, and anyone a client left a tip for.
  const masters = team.filter((m) => m.role === "master" || lines.some((l) => l.masterId === m.id) || tipRows.some((x) => x.staffId === m.id)).map((m) => {
    const mine = lines.filter((l) => l.masterId === m.id);
    const r = mine.reduce((n, l) => n + net(l), 0), b = mine.reduce((n, l) => n + base(l), 0);
    const myTips = tipRows.filter((x) => x.staffId === m.id).map((x) => ({ ...x, day: dayOf.get(x.ticketId)! }));
    return { ...m, count: mine.reduce((n, l) => n + l.qty, 0), revenue: r, base: b, commission: Math.round((b * m.commissionPct) / 100), tips: myTips.reduce((n, x) => n + x.amountCents, 0), tipRows: myTips, lines: mine.map((l) => ({ ...l, net: net(l), base: base(l), ticketKind: kindOf.get(l.ticketId)!, day: dayOf.get(l.ticketId)! })) };
  }).filter((m) => m.role === "master" || m.count > 0 || m.tips > 0);

  const top = (kind: string) => {
    const m = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const l of lines.filter((x) => x.kind === kind)) { const e = m.get(l.name) ?? { name: l.name, qty: 0, revenue: 0 }; e.qty += l.qty; e.revenue += net(l); m.set(l.name, e); }
    return [...m.values()].sort((a, b) => b.revenue - a.revenue);
  };

  const appts = await db.select({ status: appointments.status, source: appointments.source }).from(appointments).where(and(gte(appointments.day, from), lte(appointments.day, to)));
  const newClients = (await db.select({ at: clients.createdAt }).from(clients)).filter((c) => { const d = salonDay(c.at); return d >= from && d <= to; }).length;
  const openVouchers = (await db.select().from(vouchers)).filter((v) => v.balanceCents > 0);
  const openPackages = (await db.select().from(clientPackages)).filter((p) => p.sessionsLeft > 0);

  // Commissions handed over for work done in the period: money that left the drawer without being a refund or a sale.
  const commissionsPaid = (await db.select().from(cashMovements)).filter((m) => m.payeeId && m.payFrom && m.payFrom >= from && m.payFrom <= to).reduce((n, m) => n - m.amountCents, 0);
  const commissionsDue = masters.reduce((n, m) => n + m.commission, 0);
  // Services offered by the salon and team-rate tickets: how many, what was paid on them, and what they cost
  // the salon (the masters' commission on them, less what was paid).
  const special = paid.filter((t) => t.kind !== "normal");
  const specialIds = new Set(special.map((t) => t.id));
  const specialPaid = lines.filter((l) => specialIds.has(l.ticketId) && isRevenue(l)).reduce((n, l) => n + net(l), 0);
  const specialCommission = lines.filter((l) => specialIds.has(l.ticketId) && l.masterId).reduce((n, l) => n + Math.round((base(l) * (team.find((m) => m.id === l.masterId)?.commissionPct ?? 0)) / 100), 0);

  return {
    commissionsPaid, commissionsDue, special: { gifts: special.filter((t) => t.kind === "gift").length, staff: special.filter((t) => t.kind === "staff").length, paid: specialPaid, cost: specialCommission - specialPaid }, tips: tipRows.reduce((n, x) => n + x.amountCents, 0), tipRows,
    from, to, team, tickets: all, paid, lines: lines.map((l) => ({ ...l, net: net(l), day: dayOf.get(l.ticketId)! })), pays, days, masters, byMethod,
    revenue, collected, count: paid.length, average: paid.length ? Math.round(revenue / paid.length) : 0,
    discounts: paid.filter((t) => t.kind === "normal").reduce((n, t) => n + t.discountCents, 0), prepaidSold: lines.filter((l) => !isRevenue(l)).reduce((n, l) => n + net(l), 0),
    voided: all.length - paid.length, services: top("service"), products: top("product"),
    appointments: { total: appts.filter((a) => a.status !== "cancelled").length, noShow: appts.filter((a) => a.status === "noshow").length, cancelled: appts.filter((a) => a.status === "cancelled").length, online: appts.filter((a) => a.source === "online").length },
    newClients, owedVouchers: openVouchers.reduce((n, v) => n + v.balanceCents, 0), openVouchers,
    owedSessions: openPackages.reduce((n, p) => n + p.sessionsLeft * p.unitValueCents, 0), openPackages,
  };
}

/**
 * Commission already handed to a master for a period. A payment counts when the days it was made for lie inside the period.
 * `straddling` lists payments that cover days both inside and outside it: the sheet cannot tell how much of them
 * belongs here, so it does not offer to pay again.
 */
export async function commissionPaid(staffId: string, from: string, to: string) {
  const rows = (await db.select().from(cashMovements).where(eq(cashMovements.payeeId, staffId)).orderBy(asc(cashMovements.createdAt)))
    .filter((m) => m.payFrom && m.payTo && m.payFrom <= to && m.payTo >= from);
  const inside = rows.filter((m) => m.payFrom! >= from && m.payTo! <= to);
  return { paid: inside.reduce((n, m) => n - m.amountCents, 0), payments: inside, straddling: rows.filter((m) => !inside.includes(m)) };
}

/** Named periods for the dashboard's buttons. Weeks start on Monday. */
export function presetRange(preset: string, today: string): { from: string; to: string } {
  const wd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const first = `${today.slice(0, 8)}01`;
  switch (preset) {
    case "yesterday": return { from: addDays(today, -1), to: addDays(today, -1) };
    case "week": return { from: addDays(today, -wd), to: today };
    case "month": return { from: first, to: today };
    case "last-month": { const end = addDays(first, -1); return { from: `${end.slice(0, 8)}01`, to: end }; }
    default: return { from: today, to: today };
  }
}
