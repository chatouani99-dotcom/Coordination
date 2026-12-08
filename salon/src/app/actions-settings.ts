"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { packages, services, staff, staffBreaks, staffHours, MONEY_METHODS } from "@/db/schema";
import { audit, fields, flag, money, refuse, run, type Result } from "@/lib/action-kit";
import { newId } from "@/lib/crypto";
import { isDay } from "@/lib/format";
import { getSettings, saveSetting, type DayHours } from "@/lib/settings";
import { salonDay } from "@/lib/format";

const hhmmToMin = z.string().regex(/^\d{1,2}:\d{2}$/).transform((s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; });
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export async function saveSalon(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({
      name: z.string().trim().min(1).max(60), tagline: z.string().trim().max(60), address: z.string().trim().max(120),
      phone: z.string().trim().max(40), whatsapp: z.string().trim().max(20).transform((x) => x.replace(/\D/g, "")), receiptFooter: z.string().trim().max(120),
      mapUrl: z.string().trim().max(200).refine((x) => !x || /^https:\/\/\S+$/.test(x)),
    }).parse(fields(fd));
    await saveSetting("salon", v);
    await audit(db, me.id, "settings.update", "settings", "salon");
    revalidatePath("/", "layout");
  }, "admin");
}

export async function saveHours(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const f = fields(fd);
    const hours: DayHours[] = [];
    for (let d = 0; d < 7; d++) {
      const open = hhmmToMin.parse(f[`open${d}`]), close = hhmmToMin.parse(f[`close${d}`]), closed = f[`closed${d}`] === "on";
      if (!closed && close <= open) refuse("Closing time must be after opening time.");
      hours.push({ open, close, closed });
    }
    await saveSetting("hours", hours);
    await audit(db, me.id, "settings.update", "settings", "hours");
    revalidatePath("/", "layout");
  }, "admin");
}

export async function saveRules(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const f = fields(fd);
    const methods = MONEY_METHODS.filter((m) => f[`method_${m}`] === "on");
    if (!methods.length) refuse("Keep at least one payment method.");
    const v = z.object({
      discountLimitPct: int(0, 100), loyaltyEnabled: flag, pointsPer10Mad: int(1, 100), pointValue: money, minRedeem: int(0, 100000),
      bookingEnabled: flag, leadMinutes: int(0, 10080), daysAhead: int(1, 180), needsConfirmation: flag, mastersBooking: z.enum(["direct", "approval", "off"]),
      rateEUR: money, rateUSD: money, rateGBP: money,
    }).parse(f);
    await saveSetting("currencies", { EUR: v.rateEUR, USD: v.rateUSD, GBP: v.rateGBP });
    await saveSetting("payments", { methods });
    await saveSetting("discountLimitPct", v.discountLimitPct);
    await saveSetting("loyalty", { enabled: v.loyaltyEnabled, pointsPer10Mad: v.pointsPer10Mad, pointValueCents: v.pointValue, minRedeem: v.minRedeem });
    await saveSetting("booking", { enabled: v.bookingEnabled, leadMinutes: v.leadMinutes, daysAhead: v.daysAhead, needsConfirmation: v.needsConfirmation, masters: v.mastersBooking });
    await audit(db, me.id, "settings.update", "settings", "rules", { methods, ...v });
    revalidatePath("/", "layout");
  }, "admin");
}

/** A date the salon works although the week says closed (or with other hours). Past dates drop off the list by themselves. */
export async function addOpenDay(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({ day: z.string(), open: hhmmToMin, close: hhmmToMin }).parse(fields(fd));
    const today = salonDay();
    if (!isDay(v.day)) refuse("Check the fields.");
    if (v.day < today) refuse("This day is already past.");
    if (v.close <= v.open) refuse("Closing time must be after opening time.");
    const { openDays } = await getSettings();
    const next = [...openDays.filter((o) => o.day >= today && o.day !== v.day), v].sort((a, b) => a.day.localeCompare(b.day));
    if (next.length > 60) refuse("Too many exceptional days: remove some first.");
    await saveSetting("openDays", next);
    await audit(db, me.id, "settings.update", "settings", "openDays", v);
    revalidatePath("/", "layout");
  }, "admin");
}
export async function removeOpenDay(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const day = z.string().parse(fd.get("day"));
    const { openDays } = await getSettings();
    await saveSetting("openDays", openDays.filter((o) => o.day !== day));
    await audit(db, me.id, "settings.update", "settings", "openDays", { removed: day });
    revalidatePath("/", "layout");
  }, "admin");
}

// ---------------------------------------------------------------- A master's week and her breaks
export async function saveStaffHours(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const f = fields(fd);
    const staffId = z.string().uuid().parse(f.staffId);
    const [m] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, staffId), eq(staff.role, "master")));
    if (!m) refuse("Choose a master.");
    const rows: (typeof staffHours.$inferInsert)[] = [];
    for (let d = 0; d < 7; d++) {
      if (f[`works${d}`] !== "on") continue;
      const startMin = hhmmToMin.parse(f[`from${d}`]), endMin = hhmmToMin.parse(f[`to${d}`]);
      if (endMin <= startMin) refuse("Closing time must be after opening time.");
      rows.push({ id: newId(), staffId, weekday: d, startMin, endMin });
    }
    // "Follows the salon's hours" is stored as no rows at all; a week with no working day would hide her from bookings by mistake.
    if (f.custom === "on" && !rows.length) refuse("Tick at least one working day, or let her follow the salon's hours.");
    await db.transaction(async (tx) => {
      await tx.delete(staffHours).where(eq(staffHours.staffId, staffId));
      if (f.custom === "on") await tx.insert(staffHours).values(rows);
    });
    await audit(db, me.id, "staff.hours", "staff", staffId);
    revalidatePath("/", "layout");
  }, "admin");
}

export async function addBreak(_: Result, fd: FormData): Promise<Result> {
  return run(async () => {
    const v = z.object({
      staffId: z.string().uuid(), when: z.string(), from: hhmmToMin, to: hhmmToMin, label: z.string().trim().max(80),
    }).parse(fields(fd));
    if (v.to <= v.from) refuse("Closing time must be after opening time.");
    // "when" is a weekday number for a break that repeats every week, or a date for a one-off absence.
    const weekly = /^[0-6]$/.test(v.when);
    if (!weekly && !isDay(v.when)) refuse("Check the fields.");
    await db.insert(staffBreaks).values({ id: newId(), staffId: v.staffId, weekday: weekly ? Number(v.when) : null, day: weekly ? null : v.when, startMin: v.from, endMin: v.to, label: v.label || null });
    revalidatePath("/", "layout");
  }, "admin");
}
export async function removeBreak(_: Result, fd: FormData): Promise<Result> {
  return run(async () => {
    await db.delete(staffBreaks).where(eq(staffBreaks.id, z.string().uuid().parse(fd.get("id"))));
    revalidatePath("/", "layout");
  }, "admin");
}

// ---------------------------------------------------------------- Packages on the price list
export async function savePackage(_: Result, fd: FormData): Promise<Result> {
  return run(async (me) => {
    const v = z.object({
      id: z.string().optional(), name: z.string().trim().min(1).max(120), serviceId: z.string().uuid(), sessions: int(2, 50), price: money, validDays: int(7, 1095), active: flag,
    }).parse(fields(fd));
    const [sv] = await db.select({ id: services.id }).from(services).where(eq(services.id, v.serviceId));
    if (!sv) refuse("Unknown service.");
    const row = { name: v.name, serviceId: v.serviceId, sessions: v.sessions, priceCents: v.price, validDays: v.validDays };
    if (v.id) await db.update(packages).set({ ...row, active: v.active }).where(eq(packages.id, v.id));
    else await db.insert(packages).values({ id: newId(), ...row });
    await audit(db, me.id, "service.update", "package", v.id ?? "new", row);
    revalidatePath("/services");
  }, "admin");
}
