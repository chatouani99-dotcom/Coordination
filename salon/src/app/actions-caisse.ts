"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  appointments, clientPackages, clients, loyaltyMoves, packages, payments, products, services, staff, stockMovements,
  ticketLines, tickets, tips, vouchers, CURRENCIES, LINE_KINDS, MONEY_METHODS, TICKET_KINDS,
} from "@/db/schema";
import { audit, fields, phone, refuse, run, upsertClient, type Result } from "@/lib/action-kit";
import { checkPin, currentStaff } from "@/lib/auth";
import { openSession } from "@/lib/cash";
import { newId } from "@/lib/crypto";
import { addDays, salonDay } from "@/lib/format";
import { foreignTender, isDiscountable, pointsFor } from "@/lib/money";
import { isAdmin, isDesk } from "@/lib/policy";
import { getSettings } from "@/lib/settings";

const VOUCHER_MIN = 5000, VOUCHER_MAX = 1_000_000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I: read aloud and typed without mistakes
const voucherCode = () => "VM" + Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const ticketInput = z.object({
  clientKey: z.string().min(8).max(40),
  lines: z.array(z.object({
    kind: z.enum(LINE_KINDS), refId: z.string().max(36), qty: z.number().int().min(1).max(99),
    unitCents: z.number().int().min(0).max(10_000_000), masterId: z.string().uuid().nullable(), clientPackageId: z.string().uuid().nullable(),
  })).min(1).max(60),
  discountCents: z.number().int().min(0),
  clientName: z.string().trim().max(120),
  clientPhone: phone,
  appointmentId: z.string().uuid().nullable(),
  pay: z.object({ cash: z.number().int().min(0), card: z.number().int().min(0), transfer: z.number().int().min(0) }),
  voucher: z.object({ code: z.string().max(30), amountCents: z.number().int().min(1) }).nullable(),
  // Foreign notes handed over for the cash part of the ticket. The rate is the salon's, read on the server.
  tender: z.object({ currency: z.enum(CURRENCIES), foreignCents: z.number().int().min(1).max(100_000_00) }).nullable(),
  pointsUsed: z.number().int().min(0).max(1_000_000),
  // Offered by the salon, or team rate: the reason is kept with the ticket.
  kind: z.enum(TICKET_KINDS).default("normal"),
  kindNote: z.string().trim().max(200).default(""),
  // On such a ticket, what the masters receive in all, decided at the caisse.
  masterPayCents: z.number().int().min(0).max(10_000_000).nullable().default(null),
  // A tip on top of the ticket, for one person of the team.
  tip: z.object({ staffId: z.string().uuid(), amountCents: z.number().int().min(1).max(1_000_000), method: z.enum(MONEY_METHODS) }).nullable().default(null),
  approver: z.object({ staffId: z.string().uuid(), pin: z.string() }).nullable(),
});

export async function createTicket(input: z.input<typeof ticketInput>): Promise<Result> {
  return run(async (me) => {
    const v = ticketInput.parse(input);
    const s = await getSettings();
    const admin = isAdmin(me.role);
    for (const m of MONEY_METHODS) if (v.pay[m] > 0 && !s.payments.methods.includes(m)) refuse("This payment method is not accepted.");
    if (v.pointsUsed > 0 && !s.loyalty.enabled) refuse("Loyalty points are not enabled.");
    const rate = v.tender ? s.currencies[v.tender.currency] : 0;
    if (v.tip && !s.payments.methods.includes(v.tip.method)) refuse("This payment method is not accepted.");
    // Cash to take from the client: the cash part of the ticket and a tip left in cash.
    const tipCash = v.tip?.method === "cash" ? v.tip.amountCents : 0, cashDue = v.pay.cash + tipCash;
    if (v.tender && (!rate || cashDue <= 0)) refuse("This currency is not accepted.");

    // The same ticket sent again (retry after a lost connection, double tap): answer with the one already recorded.
    const [already] = await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.clientKey, v.clientKey));
    if (already) return { ok: true, id: already.id };

    let approvedBy: string | null = null;
    // Enforced here as well as on the screen: a sale always belongs to an open drawer.
    const session = (await openSession()) ?? refuse("The cash drawer is not open.");
    const day = salonDay();

    const result = await db.transaction(async (tx): Promise<Result> => {
      const ids = (k: string) => v.lines.filter((l) => l.kind === k).map((l) => l.refId);
      const svc = ids("service").length ? await tx.select().from(services).where(inArray(services.id, ids("service"))) : [];
      const prod = ids("product").length ? await tx.select().from(products).where(inArray(products.id, ids("product"))).for("update") : [];
      const pkgs = ids("package").length ? await tx.select().from(packages).where(inArray(packages.id, ids("package"))) : [];
      const masters = new Set((await tx.select({ id: staff.id }).from(staff).where(eq(staff.role, "master"))).map((m) => m.id));
      const clientId = await upsertClient(tx, v.clientName || "Client", v.clientPhone);
      const cpIds = [...new Set(v.lines.map((l) => l.clientPackageId).filter((x): x is string => !!x))];
      const cps = cpIds.length ? await tx.select().from(clientPackages).where(inArray(clientPackages.id, cpIds)).for("update") : [];

      const named = v.lines.map((l) => {
        if (l.kind === "service") {
          const sv = svc.find((x) => x.id === l.refId) ?? refuse("Unknown service.");
          if (!l.masterId || !masters.has(l.masterId)) refuse("Choose the master for each service.");
          if (l.clientPackageId) {
            const cp = cps.find((x) => x.id === l.clientPackageId) ?? refuse("Unknown package.");
            if (!clientId || cp.clientId !== clientId || cp.serviceId !== sv.id) refuse("This package does not belong to this client or service.");
            if (cp.expiresOn && cp.expiresOn < day) refuse("This package has expired.");
            // A session taken from a package is worth what the client paid for it, whatever the price list says today.
            return { ...l, name: sv.name, unitCents: cp.unitValueCents };
          }
          // Listed prices are fixed for the desk; "from" prices may go up, never below the list. Admins may set any price.
          if (!admin && (sv.variablePrice ? l.unitCents < sv.priceCents : l.unitCents !== sv.priceCents)) refuse("This price needs an admin.");
          return { ...l, name: sv.name };
        }
        if (l.kind === "product") {
          const p = prod.find((x) => x.id === l.refId) ?? refuse("Unknown product.");
          if (!p.forSale || !p.active) refuse("This product is not for sale.");
          if (!admin && l.unitCents !== p.priceCents) refuse("This price needs an admin.");
          return { ...l, name: p.name, masterId: null, clientPackageId: null };
        }
        if (l.kind === "voucher") {
          if (l.unitCents < VOUCHER_MIN || l.unitCents > VOUCHER_MAX) refuse("A gift voucher is between 50 and 10 000 MAD.");
          return { ...l, qty: 1, refId: newId(), name: "Bon cadeau", masterId: null, clientPackageId: null };
        }
        const pk = pkgs.find((x) => x.id === l.refId && x.active) ?? refuse("Unknown package.");
        if (!clientId) refuse("A package needs the client's phone number.");
        return { ...l, qty: 1, unitCents: pk.priceCents, name: pk.name, masterId: null, clientPackageId: null };
      });
      for (const cp of cps) if (named.filter((l) => l.clientPackageId === cp.id).reduce((n, l) => n + l.qty, 0) > cp.sessionsLeft) refuse("Not enough sessions left in this package.");
      const sold = new Map<string, number>();
      for (const l of named) if (l.kind === "product") sold.set(l.refId, (sold.get(l.refId) ?? 0) + l.qty);
      for (const [pid, qty] of sold) if (prod.find((p) => p.id === pid)!.qty < qty) refuse("Not enough stock for this product.");

      const sum = (ls: typeof named) => ls.reduce((n, l) => n + l.qty * l.unitCents, 0);
      const subtotal = sum(named);
      const discountable = sum(named.filter(isDiscountable));
      const packagePart = sum(named.filter((l) => l.clientPackageId));
      if (v.discountCents > discountable) refuse("The discount is larger than what can be discounted.");
      if (v.kind !== "normal" && (v.masterPayCents === null || v.masterPayCents > discountable)) refuse("Check what the master receives.");
      if (v.kind !== "normal" && v.kindNote.length < 2) refuse("Write why this ticket is offered or at the team rate.");
      const total = subtotal - v.discountCents;
      const dueNow = discountable - v.discountCents; // services and products the client pays for today

      // A cashier may discount up to the limit alone; above it an admin types their PIN on the same screen.
      if (!admin && (v.kind !== "normal" || v.discountCents * 100 > discountable * s.discountLimitPct)) {
        if (!v.approver) return { error: "ADMIN_PIN" };
        const [a] = await tx.select({ role: staff.role }).from(staff).where(eq(staff.id, v.approver.staffId));
        if (!a || !isAdmin(a.role)) refuse("Not allowed.");
        const r = await checkPin(v.approver.staffId, v.approver.pin);
        if (r !== "ok") refuse(r === "locked" ? "Too many attempts. Wait 5 minutes." : "Wrong PIN.");
        approvedBy = v.approver.staffId;
      }

      const pointsValue = v.pointsUsed * s.loyalty.pointValueCents;
      let voucherRow: typeof vouchers.$inferSelect | null = null;
      if (v.voucher) {
        [voucherRow] = await tx.select().from(vouchers).where(eq(vouchers.code, normCode(v.voucher.code))).for("update");
        if (!voucherRow) refuse("Unknown gift voucher.");
        if (voucherRow.expiresOn && voucherRow.expiresOn < day) refuse("This gift voucher has expired.");
        if (voucherRow.balanceCents < v.voucher.amountCents) refuse("Not enough left on this gift voucher.");
      }
      const voucherPart = v.voucher?.amountCents ?? 0;
      // Vouchers and points pay for services and products, never for another voucher or a package.
      if (voucherPart + pointsValue > dueNow) refuse("Vouchers and points can only pay for services and products.");
      if (v.pay.cash + v.pay.card + v.pay.transfer + voucherPart + pointsValue + packagePart !== total) refuse("The payments do not add up to the total.");

      let client: typeof clients.$inferSelect | null = null;
      if (clientId) [client] = await tx.select().from(clients).where(eq(clients.id, clientId)).for("update");
      if (v.pointsUsed > 0) {
        const c = client ?? refuse("Points need the client's phone number.");
        if (v.pointsUsed < s.loyalty.minRedeem) refuse("Not enough points to use them yet.");
        if (c.points < v.pointsUsed) refuse("This client does not have that many points.");
      }
      const earned = s.loyalty.enabled && client ? pointsFor(dueNow - pointsValue, s.loyalty.pointsPer10Mad) : 0;

      if (v.tip && !(await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, v.tip.staffId), eq(staff.active, true)))).length) refuse("Choose who the tip is for.");
      let apptId: string | null = null;
      if (v.appointmentId) {
        const [a] = await tx.select({ id: appointments.id, ticketId: appointments.ticketId }).from(appointments).where(eq(appointments.id, v.appointmentId)).for("update");
        if (a?.ticketId) refuse("This appointment is already paid.");
        apptId = a?.id ?? null;
      }
      const [res] = await tx.insert(tickets).values({
        day, cashierId: me.id, clientId, clientName: v.clientName || null, subtotalCents: subtotal, discountCents: v.discountCents, totalCents: total,
        discountApprovedBy: approvedBy, kind: v.kind, kindNote: v.kind === "normal" ? null : v.kindNote, appointmentId: apptId, cashSessionId: session.id, pointsEarned: earned, clientKey: v.clientKey,
      });
      const ticketId = res.insertId;
      // What the masters receive on an offered or team-rate ticket is shared between the service lines in proportion to their price.
      const paidWork = v.kind === "normal" ? [] : named.filter((l) => l.kind === "service" && l.masterId && !l.clientPackageId);
      const workTotal = paidWork.reduce((n, l) => n + l.qty * l.unitCents, 0);
      if (v.kind !== "normal" && v.masterPayCents! > 0 && !workTotal) refuse("Check what the master receives.");
      let masterLeft = v.masterPayCents ?? 0;
      const lineCommission = new Map(paidWork.map((l, i) => {
        const part = i === paidWork.length - 1 ? masterLeft : Math.round(((v.masterPayCents ?? 0) * l.qty * l.unitCents) / workTotal);
        masterLeft -= part;
        return [l, part] as const;
      }));
      await tx.insert(ticketLines).values(named.map((l) => ({ id: newId(), ticketId, kind: l.kind, refId: l.refId, name: l.name, qty: l.qty, unitCents: l.unitCents, masterId: l.masterId, clientPackageId: l.clientPackageId, commissionCents: lineCommission.get(l) ?? null })));
      let tipDrawer = tipCash;
      const pays: (typeof payments.$inferInsert)[] = MONEY_METHODS.filter((m) => v.pay[m] > 0 && !(m === "cash" && v.tender)).map((m) => ({ id: newId(), ticketId, method: m, amountCents: v.pay[m] }));
      if (v.tender) {
        // The notes cover what they are worth; the change, or what is still missing, is in dirhams.
        // They pay the ticket first, then the tip: the payment rows never hold more than the ticket's cash part.
        const t = foreignTender(v.tender.foreignCents, rate, cashDue);
        const onTicket = Math.min(t.covers, v.pay.cash);
        pays.push({ id: newId(), ticketId, method: "cash", amountCents: onTicket, currency: v.tender.currency, foreignCents: v.tender.foreignCents, rateCents: rate, changeCents: t.change });
        if (v.pay.cash > onTicket) pays.push({ id: newId(), ticketId, method: "cash", amountCents: v.pay.cash - onTicket });
        tipDrawer = t.stillDue - (v.pay.cash - onTicket);
        await audit(tx, me.id, "ticket.foreign_cash", "ticket", ticketId, { currency: v.tender.currency, foreignCents: v.tender.foreignCents, rateCents: rate, changeCents: t.change });
      }
      if (voucherRow) pays.push({ id: newId(), ticketId, method: "voucher", amountCents: voucherPart, voucherId: voucherRow.id });
      if (pointsValue) pays.push({ id: newId(), ticketId, method: "points", amountCents: pointsValue });
      if (packagePart) pays.push({ id: newId(), ticketId, method: "package", amountCents: packagePart });
      if (pays.length) await tx.insert(payments).values(pays);
      if (v.tip) {
        await tx.insert(tips).values({ id: newId(), ticketId, staffId: v.tip.staffId, amountCents: v.tip.amountCents, method: v.tip.method, drawerCents: tipDrawer });
        await audit(tx, me.id, "ticket.tip", "ticket", ticketId, { ...v.tip });
      }

      for (const [pid, qty] of sold) {
        await tx.update(products).set({ qty: sql`${products.qty} - ${qty}` }).where(eq(products.id, pid));
        await tx.insert(stockMovements).values({ id: newId(), productId: pid, delta: -qty, reason: "sale", ticketId, staffId: me.id });
      }
      if (voucherRow) await tx.update(vouchers).set({ balanceCents: voucherRow.balanceCents - voucherPart }).where(eq(vouchers.id, voucherRow.id));
      for (const cp of cps) {
        const used = named.filter((l) => l.clientPackageId === cp.id).reduce((n, l) => n + l.qty, 0);
        await tx.update(clientPackages).set({ sessionsLeft: cp.sessionsLeft - used }).where(eq(clientPackages.id, cp.id));
      }
      for (const l of named) {
        if (l.kind === "voucher") {
          let code = voucherCode();
          while ((await tx.select({ id: vouchers.id }).from(vouchers).where(eq(vouchers.code, code))).length) code = voucherCode();
          await tx.insert(vouchers).values({ id: l.refId, code, initialCents: l.unitCents, balanceCents: l.unitCents, soldTicketId: ticketId, note: v.clientName || null, expiresOn: addDays(day, 365) });
        }
        if (l.kind === "package") {
          const pk = pkgs.find((x) => x.id === l.refId)!;
          await tx.insert(clientPackages).values({
            id: newId(), clientId: clientId!, packageId: pk.id, name: pk.name, serviceId: pk.serviceId, sessionsTotal: pk.sessions, sessionsLeft: pk.sessions,
            unitValueCents: Math.round(pk.priceCents / pk.sessions), soldTicketId: ticketId, expiresOn: addDays(day, pk.validDays),
          });
        }
      }
      const delta = earned - v.pointsUsed;
      if (client && (earned || v.pointsUsed)) {
        await tx.update(clients).set({ points: client.points + delta }).where(eq(clients.id, client.id));
        if (v.pointsUsed) await tx.insert(loyaltyMoves).values({ id: newId(), clientId: client.id, delta: -v.pointsUsed, ticketId, reason: "redeem" });
        if (earned) await tx.insert(loyaltyMoves).values({ id: newId(), clientId: client.id, delta: earned, ticketId, reason: "earn" });
      }
      if (apptId) {
        // Once paid, the appointment shows what was really done: the services on its ticket, not what was first booked.
        const done = named.filter((l) => l.kind === "service").flatMap((l) => Array.from({ length: l.qty }, () => ({ serviceId: l.refId, name: svc.find((x) => x.id === l.refId)!.name, priceCents: l.unitCents, durationMin: svc.find((x) => x.id === l.refId)!.durationMin })));
        await tx.update(appointments).set({ ticketId, status: "done", ...(done.length ? { items: done } : {}) }).where(eq(appointments.id, apptId));
      }
      if (v.discountCents) await audit(tx, me.id, "ticket.discount", "ticket", ticketId, { discountCents: v.discountCents, base: discountable, approvedBy });
      if (v.kind !== "normal") await audit(tx, me.id, `ticket.${v.kind}`, "ticket", ticketId, { note: v.kindNote, normalPrice: discountable, paid: discountable - v.discountCents, masterReceives: v.masterPayCents, approvedBy });
      return { ok: true, id: ticketId };
    });
    revalidatePath("/", "layout");
    return result;
  }, "desk", "createTicket");
}

export async function voidTicket(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ id: z.coerce.number().int(), reason: z.string().trim().min(3).max(200) }).parse(fields(fd));
    await db.transaction(async (tx) => {
      const [t] = await tx.select().from(tickets).where(eq(tickets.id, v.id)).for("update");
      if (!t) refuse("Ticket not found.");
      if (t.status === "void") refuse("This ticket is already cancelled.");
      const lines = await tx.select().from(ticketLines).where(eq(ticketLines.ticketId, v.id));
      const pays = await tx.select().from(payments).where(eq(payments.ticketId, v.id));
      // What this ticket sold in advance can only be taken back while nobody has used it.
      const soldV = await tx.select().from(vouchers).where(eq(vouchers.soldTicketId, v.id)).for("update");
      if (soldV.some((x) => x.balanceCents !== x.initialCents)) refuse("A gift voucher sold on this ticket has already been used.");
      const soldP = await tx.select().from(clientPackages).where(eq(clientPackages.soldTicketId, v.id)).for("update");
      if (soldP.some((x) => x.sessionsLeft !== x.sessionsTotal)) refuse("A package sold on this ticket has already been used.");

      await tx.update(tickets).set({ status: "void", voidedBy: me.id, voidReason: v.reason }).where(eq(tickets.id, v.id));
      for (const l of lines) {
        if (l.kind === "product") {
          await tx.update(products).set({ qty: sql`${products.qty} + ${l.qty}` }).where(eq(products.id, l.refId));
          await tx.insert(stockMovements).values({ id: newId(), productId: l.refId, delta: l.qty, reason: "void", ticketId: v.id, staffId: me.id });
        }
        if (l.clientPackageId) await tx.update(clientPackages).set({ sessionsLeft: sql`${clientPackages.sessionsLeft} + ${l.qty}` }).where(eq(clientPackages.id, l.clientPackageId));
      }
      for (const p of pays) if (p.method === "voucher" && p.voucherId) await tx.update(vouchers).set({ balanceCents: sql`${vouchers.balanceCents} + ${p.amountCents}` }).where(eq(vouchers.id, p.voucherId));
      if (soldV.length) await tx.delete(vouchers).where(eq(vouchers.soldTicketId, v.id));
      if (soldP.length) await tx.delete(clientPackages).where(eq(clientPackages.soldTicketId, v.id));
      // Points given by this ticket are taken back, points spent on it are returned.
      const moves = await tx.select().from(loyaltyMoves).where(eq(loyaltyMoves.ticketId, v.id));
      const undo = -moves.reduce((n, m) => n + m.delta, 0);
      if (t.clientId && undo) {
        await tx.update(clients).set({ points: sql`greatest(0, ${clients.points} + ${undo})` }).where(eq(clients.id, t.clientId));
        await tx.insert(loyaltyMoves).values({ id: newId(), clientId: t.clientId, delta: undo, ticketId: v.id, reason: "void" });
      }
      await tx.update(appointments).set({ ticketId: null }).where(eq(appointments.ticketId, v.id));
      await audit(tx, me.id, "ticket.void", "ticket", v.id, { reason: v.reason, totalCents: t.totalCents });
    });
    revalidatePath("/", "layout");
  }, "admin");
}

// ---------------------------------------------------------------- Look-ups used while building a ticket or a booking
export type ClientCard = {
  id: string; name: string; phone: string | null; notes: string | null; points: number;
  packages: { id: string; name: string; serviceId: string; sessionsLeft: number; unitValueCents: number; expiresOn: string | null }[];
  last: { day: string; masterId: string; serviceIds: string[]; names: string[] } | null;
};
/** Clients matching a name or phone, each with what the desk needs next: points, packages, and her last visit to rebook. */
export async function findClients(q: string): Promise<ClientCard[]> {
  const me = await currentStaff();
  const term = q.trim().slice(0, 60);
  if (!me || !isDesk(me.role) || term.length < 2) return [];
  const digits = term.replace(/[^\d+]/g, "");
  const rows = await db.select().from(clients)
    .where(or(like(clients.name, `%${term}%`), digits.length >= 3 ? like(clients.phone, `%${digits}%`) : undefined)).orderBy(desc(clients.createdAt)).limit(8);
  const today = salonDay();
  return Promise.all(rows.map(async (c) => {
    const cps = await db.select().from(clientPackages).where(eq(clientPackages.clientId, c.id));
    const [a] = await db.select().from(appointments).where(and(eq(appointments.clientId, c.id), inArray(appointments.status, ["done", "arrived", "booked"]))).orderBy(desc(appointments.day)).limit(1);
    return {
      id: c.id, name: c.name, phone: c.phone, notes: c.notes, points: c.points,
      packages: cps.filter((p) => p.sessionsLeft > 0 && (!p.expiresOn || p.expiresOn >= today)).map((p) => ({ id: p.id, name: p.name, serviceId: p.serviceId, sessionsLeft: p.sessionsLeft, unitValueCents: p.unitValueCents, expiresOn: p.expiresOn })),
      last: a ? { day: a.day, masterId: a.masterId, serviceIds: a.items.map((i) => i.serviceId), names: a.items.map((i) => i.name) } : null,
    };
  }));
}

export async function checkVoucher(code: string): Promise<{ error?: string; balanceCents?: number; code?: string }> {
  const me = await currentStaff();
  if (!me || !isDesk(me.role)) return { error: "Not allowed." };
  const [vch] = await db.select().from(vouchers).where(eq(vouchers.code, normCode(code)));
  if (!vch) return { error: "Unknown gift voucher." };
  if (vch.expiresOn && vch.expiresOn < salonDay()) return { error: "This gift voucher has expired." };
  if (vch.balanceCents <= 0) return { error: "Nothing left on this gift voucher." };
  return { balanceCents: vch.balanceCents, code: vch.code };
}
