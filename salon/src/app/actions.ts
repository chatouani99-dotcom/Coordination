"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  appointments, auditLog, sessions, cashMovements, cashSessions, clients, payments, products, services, staff, stockMovements,
  ticketLines, tickets, APPT_STATUS, LOCALES, MOVE_REASONS, ROLES, type ApptItem,
} from "@/db/schema";
import { checkPin, createSession, currentStaff, deviceTrusted, trustDevice, type Me } from "@/lib/auth";
import { expectedCash, openSession } from "@/lib/cash";
import { hashPassword, newId, sha256 } from "@/lib/crypto";
import { allowAttempt, clearAttempts, clientIp } from "@/lib/throttle";
import { getSettings, saveSetting } from "@/lib/settings";
import { CLOSE_MIN, isDay, OPEN_MIN, parseMad, salonDay } from "@/lib/format";
import { ACCEPTED_METHODS, discountNeedsApproval, isAdmin, isDesk, overlaps } from "@/lib/policy";

export type Result = { error?: string; ok?: boolean; id?: number | string };
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A refusal the user can act on; anything else is a bug and surfaces as a generic error. */
class Refused extends Error {}
const refuse = (msg: string): never => { throw new Refused(msg); };
async function run(fn: (me: Me) => Promise<Result | void>, who: "any" | "desk" | "admin" = "any"): Promise<Result> {
  const me = await currentStaff();
  if (!me) return { error: "Session expired. Sign in again." };
  if ((who === "desk" && !isDesk(me.role)) || (who === "admin" && !isAdmin(me.role))) return { error: "Not allowed." };
  try { return (await fn(me)) ?? { ok: true }; }
  catch (e) {
    if (e instanceof Refused) return { error: e.message };
    if (e instanceof z.ZodError) return { error: "Check the fields." };
    throw e;
  }
}
const audit = (tx: Tx | typeof db, staffId: string | null, action: string, entity: string, entityId: string | number, data?: unknown) =>
  tx.insert(auditLog).values({ id: newId(), staffId, action, entity, entityId: String(entityId), data: data ?? null });
const money = z.string().transform((s, ctx) => { const v = parseMad(s); if (v === null) { ctx.addIssue({ code: "custom", message: "amount" }); return z.NEVER; } return v; });
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
const flag = z.string().optional().transform((v) => v === "on" || v === "1");

// ---------------------------------------------------------------- Sign-in
export async function enterSalonCode(_: Result, fd: FormData): Promise<Result> {
  // Ten guesses per quarter of an hour from one address, then half an hour of silence.
  const key = `code:${await clientIp()}`;
  if (!(await allowAttempt(key, 10, 900, 1800))) return { error: "Too many attempts. Try again later." };
  if (!(await trustDevice(String(fd.get("code") ?? "")))) return { error: "Wrong code." };
  await clearAttempts(key);
  return { ok: true };
}
export async function login(staffId: string, pin: string): Promise<Result> {
  if (!(await deviceTrusted())) return { error: "Not allowed." };
  // Besides the per-account lock: one address cannot keep trying account after account.
  if (!(await allowAttempt(`pin:${await clientIp()}`, 40, 900, 1800))) return { error: "Too many attempts. Try again later." };
  const r = await checkPin(staffId, pin);
  if (r !== "ok") await audit(db, staffId, r === "locked" ? "login.locked" : "login.failed", "staff", staffId);
  if (r === "locked") return { error: "Too many attempts. Wait 5 minutes." };
  if (r === "bad") return { error: "Wrong PIN." };
  await audit(db, staffId, "login.ok", "staff", staffId);
  await createSession(staffId);
  // No redirect from here: the browser moves on by itself. A redirect issued by an action makes the server
  // fetch the next page from itself, which the hosting does not allow, and the screen would stay frozen.
  return { ok: true };
}
export async function setMyLocale(fd: FormData) {
  const me = await currentStaff();
  const locale = z.enum(LOCALES).safeParse(fd.get("locale"));
  if (me && locale.success) await db.update(staff).set({ locale: locale.data }).where(eq(staff.id, me.id));
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- Clients
/** Finds the client by phone, or creates one; a booking without a phone stays a name on the appointment. */
async function upsertClient(tx: Tx, name: string, phone: string | null): Promise<string | null> {
  if (!phone) return null;
  const [c] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.phone, phone)).limit(1);
  if (c) return c.id;
  const id = newId();
  await tx.insert(clients).values({ id, name, phone });
  return id;
}
const phone = z.string().trim().max(40).transform((v) => v.replace(/[^\d+]/g, "") || null);
export async function saveClient(_: Result, fd: FormData): Promise<Result> {
  return run(async () => {
    const v = z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(120), phone, notes: z.string().trim().max(2000) }).parse(fields(fd));
    if (v.phone) {
      const [dup] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.phone, v.phone), ne(clients.id, v.id ?? ""))).limit(1);
      if (dup) refuse("A client with this phone already exists.");
    }
    if (v.id) await db.update(clients).set({ name: v.name, phone: v.phone, notes: v.notes || null }).where(eq(clients.id, v.id));
    else await db.insert(clients).values({ id: newId(), name: v.name, phone: v.phone, notes: v.notes || null });
    revalidatePath("/clients");
  }, "desk");
}

// ---------------------------------------------------------------- Agenda
const apptInput = z.object({
  id: z.string().uuid().optional(),
  day: z.string().refine(isDay),
  startMin: z.number().int().min(0).max(1439),
  durationMin: z.number().int().min(5).max(600),
  masterId: z.string().uuid(),
  clientName: z.string().trim().min(1).max(120),
  clientPhone: phone,
  serviceIds: z.array(z.string().uuid()).min(1).max(20),
  note: z.string().trim().max(500),
});
export async function saveAppointment(input: z.input<typeof apptInput>): Promise<Result> {
  return run(async (me) => {
    const v = apptInput.parse(input);
    if (v.startMin < OPEN_MIN || v.startMin + v.durationMin > CLOSE_MIN) refuse("Outside opening hours.");
    await db.transaction(async (tx) => {
      // Lock the master's row so two desks cannot book the same slot at the same moment.
      const [m] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, v.masterId), eq(staff.role, "master"), eq(staff.active, true))).for("update");
      if (!m) refuse("Choose a master.");
      const same = await tx.select({ id: appointments.id, startMin: appointments.startMin, durationMin: appointments.durationMin }).from(appointments)
        .where(and(eq(appointments.day, v.day), eq(appointments.masterId, v.masterId), inArray(appointments.status, ["booked", "arrived", "done"])));
      if (same.some((a) => a.id !== v.id && overlaps(a.startMin, a.durationMin, v.startMin, v.durationMin))) refuse("This master is already booked at that time.");
      const svc = await tx.select().from(services).where(inArray(services.id, v.serviceIds));
      if (svc.length !== new Set(v.serviceIds).size) refuse("Unknown service.");
      const items: ApptItem[] = v.serviceIds.map((sid) => { const s = svc.find((x) => x.id === sid)!; return { serviceId: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin }; });
      const clientId = await upsertClient(tx, v.clientName, v.clientPhone);
      const row = { day: v.day, startMin: v.startMin, durationMin: v.durationMin, masterId: v.masterId, clientId, clientName: v.clientName, clientPhone: v.clientPhone, items, note: v.note || null };
      if (v.id) {
        const [old] = await tx.select({ ticketId: appointments.ticketId }).from(appointments).where(eq(appointments.id, v.id));
        if (!old) refuse("Appointment not found.");
        if (old.ticketId) refuse("Already paid: this appointment can no longer be changed.");
        await tx.update(appointments).set(row).where(eq(appointments.id, v.id));
      } else await tx.insert(appointments).values({ id: newId(), ...row, createdBy: me.id });
    });
    revalidatePath("/agenda");
  }, "desk");
}

export async function setAppointmentStatus(id: string, status: (typeof APPT_STATUS)[number]): Promise<Result> {
  return run(async (me) => {
    const [a] = await db.select().from(appointments).where(eq(appointments.id, id));
    if (!a) refuse("Appointment not found.");
    // A master only marks her own clients arrived or finished; the desk decides cancellations and no-shows.
    if (!isDesk(me.role) && (a.masterId !== me.id || !["arrived", "done"].includes(status))) refuse("Not allowed.");
    if (a.ticketId && status !== "done") refuse("Already paid: this appointment can no longer be changed.");
    await db.update(appointments).set({ status }).where(eq(appointments.id, id));
    if (status === "cancelled" || status === "noshow") await audit(db, me.id, `appointment.${status}`, "appointment", id, { client: a.clientName, day: a.day });
    revalidatePath("/agenda");
  });
}

/** Extra done in the chair (nail art, repair): added by the master so the desk does not forget it. */
export async function addAppointmentItem(id: string, serviceId: string): Promise<Result> {
  return run(async (me) => {
    const [a] = await db.select().from(appointments).where(eq(appointments.id, id));
    if (!a) refuse("Appointment not found.");
    if (!isDesk(me.role) && a.masterId !== me.id) refuse("Not allowed.");
    if (a.ticketId) refuse("Already paid: this appointment can no longer be changed.");
    const [s] = await db.select().from(services).where(and(eq(services.id, serviceId), eq(services.active, true)));
    if (!s) refuse("Unknown service.");
    await db.update(appointments).set({ items: [...a.items, { serviceId: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin }] }).where(eq(appointments.id, id));
    revalidatePath("/agenda");
  });
}

// ---------------------------------------------------------------- Caisse
const ticketInput = z.object({
  lines: z.array(z.object({
    kind: z.enum(["service", "product"]), refId: z.string().uuid(), qty: z.number().int().min(1).max(99),
    unitCents: z.number().int().min(0).max(10_000_000), masterId: z.string().uuid().nullable(),
  })).min(1).max(60),
  discountCents: z.number().int().min(0),
  clientName: z.string().trim().max(120),
  clientPhone: phone,
  appointmentId: z.string().uuid().nullable(),
  pay: z.object({ cash: z.number().int().min(0), card: z.number().int().min(0), transfer: z.number().int().min(0) }),
  approver: z.object({ staffId: z.string().uuid(), pin: z.string() }).nullable(),
});
export async function createTicket(input: z.input<typeof ticketInput>): Promise<Result> {
  return run(async (me) => {
    const v = ticketInput.parse(input);
    const admin = isAdmin(me.role);
    const subtotal = v.lines.reduce((n, l) => n + l.qty * l.unitCents, 0);
    if (v.discountCents > subtotal) refuse("The discount is larger than the ticket.");
    const total = subtotal - v.discountCents;
    if (v.pay.cash + v.pay.card + v.pay.transfer !== total) refuse("The payments do not add up to the total.");
    if ((["cash", "card", "transfer"] as const).some((m) => v.pay[m] > 0 && !ACCEPTED_METHODS.includes(m))) refuse("This payment method is not accepted.");

    let approvedBy: string | null = null;
    if (discountNeedsApproval(me.role, subtotal, v.discountCents)) {
      if (!v.approver) return { error: "ADMIN_PIN" };
      const [a] = await db.select({ role: staff.role }).from(staff).where(eq(staff.id, v.approver.staffId));
      if (!a || !isAdmin(a.role)) refuse("Not allowed.");
      const r = await checkPin(v.approver.staffId, v.approver.pin);
      if (r !== "ok") refuse(r === "locked" ? "Too many attempts. Wait 5 minutes." : "Wrong PIN.");
      approvedBy = v.approver.staffId;
    }
    const session = await openSession();
    const day = salonDay();

    const id = await db.transaction(async (tx) => {
      const svcIds = v.lines.filter((l) => l.kind === "service").map((l) => l.refId);
      const prodIds = v.lines.filter((l) => l.kind === "product").map((l) => l.refId);
      const svc = svcIds.length ? await tx.select().from(services).where(inArray(services.id, svcIds)) : [];
      const prod = prodIds.length ? await tx.select().from(products).where(inArray(products.id, prodIds)).for("update") : [];
      const masters = new Set((await tx.select({ id: staff.id }).from(staff).where(eq(staff.role, "master"))).map((m) => m.id));
      const named = v.lines.map((l) => {
        if (l.kind === "service") {
          const s = svc.find((x) => x.id === l.refId) ?? refuse("Unknown service.");
          if (!l.masterId || !masters.has(l.masterId)) refuse("Choose the master for each service.");
          // Listed prices are fixed for the desk; "from" prices may go up, never below the list. Admins may set any price.
          if (!admin && (s.variablePrice ? l.unitCents < s.priceCents : l.unitCents !== s.priceCents)) refuse("This price needs an admin.");
          return { ...l, name: s.name };
        }
        const p = prod.find((x) => x.id === l.refId) ?? refuse("Unknown product.");
        if (!p.forSale || !p.active) refuse("This product is not for sale.");
        if (!admin && l.unitCents !== p.priceCents) refuse("This price needs an admin.");
        return { ...l, name: p.name, masterId: null };
      });
      const sold = new Map<string, number>();
      for (const l of named) if (l.kind === "product") sold.set(l.refId, (sold.get(l.refId) ?? 0) + l.qty);
      for (const [pid, qty] of sold) if (prod.find((p) => p.id === pid)!.qty < qty) refuse("Not enough stock for this product.");

      let apptId: string | null = null;
      if (v.appointmentId) {
        const [a] = await tx.select({ id: appointments.id, ticketId: appointments.ticketId }).from(appointments).where(eq(appointments.id, v.appointmentId)).for("update");
        if (a?.ticketId) refuse("This appointment is already paid.");
        apptId = a?.id ?? null;
      }
      const clientId = await upsertClient(tx, v.clientName || "Client", v.clientPhone);
      const [res] = await tx.insert(tickets).values({
        day, cashierId: me.id, clientId, clientName: v.clientName || null, subtotalCents: subtotal, discountCents: v.discountCents, totalCents: total,
        discountApprovedBy: approvedBy, appointmentId: apptId, cashSessionId: session?.id ?? null,
      });
      const ticketId = res.insertId;
      await tx.insert(ticketLines).values(named.map((l) => ({ id: newId(), ticketId, kind: l.kind, refId: l.refId, name: l.name, qty: l.qty, unitCents: l.unitCents, masterId: l.masterId })));
      const pays = (["cash", "card", "transfer"] as const).filter((m) => v.pay[m] > 0).map((m) => ({ id: newId(), ticketId, method: m, amountCents: v.pay[m] }));
      if (pays.length) await tx.insert(payments).values(pays);
      for (const [pid, qty] of sold) {
        await tx.update(products).set({ qty: sql`${products.qty} - ${qty}` }).where(eq(products.id, pid));
        await tx.insert(stockMovements).values({ id: newId(), productId: pid, delta: -qty, reason: "sale", ticketId, staffId: me.id });
      }
      if (apptId) await tx.update(appointments).set({ ticketId, status: "done" }).where(eq(appointments.id, apptId));
      if (v.discountCents) await audit(tx, me.id, "ticket.discount", "ticket", ticketId, { discountCents: v.discountCents, subtotal, approvedBy });
      return ticketId;
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  }, "desk");
}

export async function voidTicket(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ id: z.coerce.number().int(), reason: z.string().trim().min(3).max(200) }).parse(fields(fd));
    await db.transaction(async (tx) => {
      const [t] = await tx.select().from(tickets).where(eq(tickets.id, v.id)).for("update");
      if (!t) refuse("Ticket not found.");
      if (t.status === "void") refuse("This ticket is already cancelled.");
      await tx.update(tickets).set({ status: "void", voidedBy: me.id, voidReason: v.reason }).where(eq(tickets.id, v.id));
      const lines = await tx.select().from(ticketLines).where(and(eq(ticketLines.ticketId, v.id), eq(ticketLines.kind, "product")));
      for (const l of lines) {
        await tx.update(products).set({ qty: sql`${products.qty} + ${l.qty}` }).where(eq(products.id, l.refId));
        await tx.insert(stockMovements).values({ id: newId(), productId: l.refId, delta: l.qty, reason: "void", ticketId: v.id, staffId: me.id });
      }
      await tx.update(appointments).set({ ticketId: null }).where(eq(appointments.ticketId, v.id));
      await audit(tx, me.id, "ticket.void", "ticket", v.id, { reason: v.reason, totalCents: t.totalCents });
    });
    revalidatePath("/", "layout");
  }, "admin");
}

// ---------------------------------------------------------------- Cash drawer
export async function openCash(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ float: money }).parse(fields(fd));
    if (await openSession()) refuse("The drawer is already open.");
    await db.insert(cashSessions).values({ id: newId(), day: salonDay(), openedBy: me.id, openedAt: new Date(), floatCents: v.float });
    revalidatePath("/journee");
  }, "desk");
}
export async function closeCash(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ counted: money, note: z.string().trim().max(500) }).parse(fields(fd));
    const s = await openSession() ?? refuse("The drawer is not open.");
    const { expected } = await expectedCash(s);
    await db.update(cashSessions).set({ closedBy: me.id, closedAt: new Date(), expectedCents: expected, countedCents: v.counted, note: v.note || null }).where(eq(cashSessions.id, s.id));
    await audit(db, me.id, "cash.close", "cash_session", s.id, { expected, counted: v.counted, difference: v.counted - expected });
    revalidatePath("/journee");
  }, "desk");
}
export async function addCashMovement(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ amount: money, reason: z.string().trim().min(2).max(200), direction: z.enum(["out", "in"]) }).parse(fields(fd));
    if (v.amount === 0) refuse("Check the fields.");
    const s = await openSession() ?? refuse("The drawer is not open.");
    await db.insert(cashMovements).values({ id: newId(), sessionId: s.id, amountCents: v.direction === "out" ? -v.amount : v.amount, reason: v.reason, staffId: me.id });
    revalidatePath("/journee");
  }, "desk");
}

// ---------------------------------------------------------------- Admin: services, stock, team
export async function saveService(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({
      id: z.string().optional(), category: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(120), price: money,
      durationMin: z.coerce.number().int().min(5).max(600), variablePrice: flag, active: flag,
    }).parse(fields(fd));
    const row = { category: v.category, name: v.name, priceCents: v.price, durationMin: v.durationMin, variablePrice: v.variablePrice, active: v.active };
    if (v.id) {
      await db.update(services).set(row).where(eq(services.id, v.id));
      await audit(db, me.id, "service.update", "service", v.id, row);
    } else {
      const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${services.sort}),0)+1` }).from(services);
      await db.insert(services).values({ id: newId(), ...row, active: true, sort: Number(n) });
    }
    revalidatePath("/services");
  }, "admin");
}

export async function saveProduct(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({
      id: z.string().optional(), category: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(160), price: money,
      lowAt: z.coerce.number().int().min(0).max(9999), qty: z.coerce.number().int().min(0).max(99999).optional(), forSale: flag, active: flag,
    }).parse(fields(fd));
    const row = { category: v.category, name: v.name, priceCents: v.price, lowAt: v.lowAt, forSale: v.forSale };
    if (v.id) await db.update(products).set({ ...row, active: v.active }).where(eq(products.id, v.id));
    else await db.transaction(async (tx) => {
      const id = newId(), qty = v.qty ?? 0;
      await tx.insert(products).values({ id, ...row, qty });
      if (qty) await tx.insert(stockMovements).values({ id: newId(), productId: id, delta: qty, reason: "receive", staffId: me.id });
    });
    revalidatePath("/stock");
  }, "admin");
}
export async function moveStock(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ productId: z.string().uuid(), qty: z.coerce.number().int().min(1).max(99999), reason: z.enum(MOVE_REASONS).exclude(["sale", "void"]), sign: z.enum(["+", "-"]), note: z.string().trim().max(200) }).parse(fields(fd));
    if (v.reason === "adjust" && !isAdmin(me.role)) refuse("Not allowed.");
    // Receiving adds, using removes; a correction goes either way.
    const delta = v.reason === "receive" ? v.qty : v.reason === "use" ? -v.qty : v.sign === "+" ? v.qty : -v.qty;
    await db.transaction(async (tx) => {
      const [p] = await tx.select({ qty: products.qty }).from(products).where(eq(products.id, v.productId)).for("update");
      if (!p) refuse("Unknown product.");
      if (p.qty + delta < 0) refuse("Stock cannot go below zero.");
      await tx.update(products).set({ qty: p.qty + delta }).where(eq(products.id, v.productId));
      await tx.insert(stockMovements).values({ id: newId(), productId: v.productId, delta, reason: v.reason, staffId: me.id, note: v.note || null });
    });
    revalidatePath("/stock");
  }, "desk");
}
export async function removeDemoProducts(): Promise<void> {
  const me = await currentStaff();
  if (!me || !isAdmin(me.role)) return;
  await db.delete(products).where(eq(products.demo, true));
  await audit(db, me.id, "stock.remove_demo", "product", "demo");
  revalidatePath("/stock");
}

export async function saveStaff(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({
      id: z.string().optional(), name: z.string().trim().min(1).max(80), role: z.enum(ROLES), locale: z.enum(LOCALES),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/), commissionPct: z.coerce.number().int().min(0).max(100),
      pin: z.string().trim().regex(/^(\d{4,8})?$/), active: flag,
    }).parse(fields(fd));
    // An admin PIN opens prices, cancellations and the team: it must be longer than a caisse or master PIN.
    if (v.pin && isAdmin(v.role) && v.pin.length < 6) refuse("An admin PIN needs at least 6 digits.");
    const row = { name: v.name, role: v.role, locale: v.locale, color: v.color, commissionPct: v.commissionPct };
    const pinHash = v.pin ? await hashPassword(v.pin) : undefined;
    if (v.id) {
      const [old] = await db.select().from(staff).where(eq(staff.id, v.id));
      if (!old) refuse("Not found.");
      // Only the owner changes owner accounts, and nobody locks themselves out.
      if ((old.role === "owner" || v.role === "owner") && me.role !== "owner") refuse("Only the owner can change an owner account.");
      if (v.id === me.id && (!v.active || v.role !== old.role)) refuse("You cannot change your own role or deactivate yourself.");
      await db.update(staff).set({ ...row, active: v.active, ...(pinHash ? { pinHash, failedPins: 0, lockedUntil: null } : {}) }).where(eq(staff.id, v.id));
      await audit(db, me.id, "staff.update", "staff", v.id, { ...row, active: v.active, pinChanged: !!pinHash });
    } else {
      if (v.role === "owner" && me.role !== "owner") refuse("Only the owner can change an owner account.");
      if (!pinHash) refuse("Choose a PIN (4 digits or more).");
      const id = newId();
      await db.insert(staff).values({ id, ...row, pinHash });
      await audit(db, me.id, "staff.create", "staff", id, row);
    }
    revalidatePath("/equipe");
  }, "admin");
}

// ---------------------------------------------------------------- Security (owner)
export async function changeSalonCode(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    if (me.role !== "owner") refuse("Only the owner can do this.");
    const v = z.object({ code: z.string().trim().min(8).max(60) }).parse(fields(fd));
    const s = await getSettings();
    await saveSetting("security", { ...s.security, salonCodeHash: sha256(v.code) });
    await audit(db, me.id, "security.salon_code_changed", "settings", "security");
    revalidatePath("/reglages");
  }, "admin");
}
/** Ends every session, including the caller's: everyone types their PIN again. */
export async function signOutEveryone(_: Result): Promise<Result> {
  return run(async (me) => {
    if (me.role !== "owner") refuse("Only the owner can do this.");
    await db.delete(sessions);
    await audit(db, me.id, "security.sign_out_everyone", "settings", "security");
  }, "admin");
}
