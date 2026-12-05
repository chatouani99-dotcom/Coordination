"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cashMovements, cashSessions, clients, products, services, sessions, staff, stockMovements, CURRENCIES, LOCALES, MOVE_REASONS, ROLES } from "@/db/schema";
import { audit, fields, flag, money, phone, refuse, run, type Result } from "@/lib/action-kit";
import { checkPin, createSession, currentStaff, deviceTrusted, trustDevice } from "@/lib/auth";
import { expectedCash, openSession } from "@/lib/cash";
import { hashPassword, newId, sha256 } from "@/lib/crypto";
import { salonDay } from "@/lib/format";
import { commissionPaid, periodReport } from "@/lib/reports";
import { isAdmin } from "@/lib/policy";
import { getSettings, saveSetting } from "@/lib/settings";
import { allowAttempt, clearAttempts, clientIp } from "@/lib/throttle";

// ---------------------------------------------------------------- Sign-in
export async function enterSalonCode(_: Result, fd: FormData): Promise<Result> {
  // Ten guesses per quarter of an hour from one address, then half an hour of silence.
  // The second, site-wide counter holds even if someone disguises their address on every try.
  const key = `code:${await clientIp()}`;
  if (!(await allowAttempt(key, 10, 900, 1800)) || !(await allowAttempt("code:all", 60, 900, 900))) return { error: "Too many attempts. Try again later." };
  if (!(await trustDevice(String(fd.get("code") ?? "")))) return { error: "Wrong code." };
  await clearAttempts(key);
  return { ok: true };
}
export async function login(staffId: string, pin: string): Promise<Result> {
  if (!(await deviceTrusted())) return { error: "Not allowed." };
  // Besides the per-account lock: one address cannot keep trying account after account.
  if (!(await allowAttempt(`pin:${await clientIp()}`, 40, 900, 1800)) || !(await allowAttempt("pin:all", 300, 900, 600))) return { error: "Too many attempts. Try again later." };
  const r = await checkPin(staffId, pin);
  if (r !== "ok") await audit(db, staffId, r === "locked" ? "login.locked" : "login.failed", "staff", staffId);
  if (r === "locked") return { error: "Too many wrong PINs. This account is blocked for a while; an admin can unblock it by setting a new PIN." };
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

// ---------------------------------------------------------------- Cash drawer
export async function openCash(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ float: money }).parse(fields(fd));
    if (await openSession()) refuse("The drawer is already open.");
    const id = newId();
    await db.insert(cashSessions).values({ id, day: salonDay(), openedBy: me.id, openedAt: new Date(), floatCents: v.float });
    // Two people pressing "open" at the same instant: the earlier one stays, the other is undone.
    const open = await db.select({ id: cashSessions.id, openedAt: cashSessions.openedAt }).from(cashSessions).where(isNull(cashSessions.closedAt));
    if (open.length > 1 && open.sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime() || a.id.localeCompare(b.id))[0].id !== id) {
      await db.delete(cashSessions).where(eq(cashSessions.id, id));
      refuse("The drawer is already open.");
    }
    revalidatePath("/journee");
  }, "desk");
}
export async function closeCash(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const f = fields(fd);
    const v = z.object({ counted: money, note: z.string().trim().max(500) }).parse(f);
    const s = await openSession() ?? refuse("The drawer is not open.");
    const { expected, foreign: expectedForeign } = await expectedCash(s);
    // Foreign notes are counted apart, each in its own currency.
    const foreign: Record<string, { expected: number; counted: number }> = {};
    for (const c of CURRENCIES) {
      const counted = f[`counted_${c}`] ? money.parse(f[`counted_${c}`]) : 0, exp = expectedForeign[c] ?? 0;
      if (exp || counted) foreign[c] = { expected: exp, counted };
    }
    await db.update(cashSessions).set({ closedBy: me.id, closedAt: new Date(), expectedCents: expected, countedCents: v.counted, foreign: Object.keys(foreign).length ? foreign : null, note: v.note || null }).where(eq(cashSessions.id, s.id));
    await audit(db, me.id, "cash.close", "cash_session", s.id, { expected, counted: v.counted, difference: v.counted - expected, foreign });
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

/** Hands a master her commission from the drawer: a cash withdrawal tied to her and to the days it pays. */
export async function payCommission(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
    const v = z.object({ staffId: z.string().min(1), from: day, to: day, amount: money }).parse(fields(fd));
    if (v.amount <= 0 || v.from > v.to) refuse("Check the fields.");
    const m = (await periodReport(v.from, v.to)).masters.find((x) => x.id === v.staffId) ?? refuse("Check the fields.");
    const done = await commissionPaid(v.staffId, v.from, v.to);
    if (done.straddling.length) refuse("A commission payment already covers part of this period. Choose the same dates as that payment.");
    if (v.amount > m.commission + m.tips - done.paid) refuse("This is more than the commission still owed for this period.");
    const s = await openSession() ?? refuse("The drawer is not open.");
    if (v.amount > (await expectedCash(s)).expected) refuse("There is not enough cash in the drawer.");
    const d = (x: string) => x.slice(5).split("-").reverse().join("/");
    const id = newId();
    await db.insert(cashMovements).values({ id, sessionId: s.id, amountCents: -v.amount, reason: `${m.tips > 0 ? (m.commission > 0 ? "Commission + pourboires" : "Pourboires") : "Commission"} ${m.name} ${v.from === v.to ? d(v.from) : `${d(v.from)}-${d(v.to)}`}`, staffId: me.id, payeeId: v.staffId, payFrom: v.from, payTo: v.to });
    await audit(db, me.id, "commission.paid", "staff", v.staffId, { amountCents: v.amount, from: v.from, to: v.to });
    revalidatePath("/journee"); revalidatePath("/rapports");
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

/** The desk opened the drawer without a sale (to give change, to check): allowed, and written down. */
export async function noteDrawerOpened(): Promise<Result> {
  return run(async (me) => { await audit(db, me.id, "drawer.opened", "cash", "manual"); }, "desk", "noteDrawerOpened");
}
