import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, staff, throttle, type Locale, type Role } from "@/db/schema";
import { newToken, sha256, verifyPassword } from "./crypto";
import { isAdmin, isDesk } from "./policy";
import { getSettings } from "./settings";

const COOKIE = "vdm_session";
const DEVICE = "vdm_device";
const SESSION_HOURS = 16; // one working day: the shared caisse never stays signed in overnight
export const MAX_PIN_TRIES = 5;
export const LOCK_MINUTES = 5;

export type Me = { id: string; name: string; role: Role; locale: Locale; color: string };

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };

/**
 * The salon code is typed once per device; without it the login screen does not even list the team.
 * The owner can replace it in Settings: every device then has to type the new one.
 */
async function salonCodeHash(): Promise<string | null> {
  const stored = (await getSettings()).security.salonCodeHash;
  if (stored) return stored;
  return process.env.SALON_CODE ? sha256(process.env.SALON_CODE) : null;
}
const deviceMark = (codeHash: string) => sha256(`device:${codeHash}`);
export async function deviceTrusted(): Promise<boolean> {
  const hash = await salonCodeHash();
  if (!hash) return process.env.NODE_ENV !== "production";
  return (await cookies()).get(DEVICE)?.value === deviceMark(hash);
}
export async function trustDevice(code: string): Promise<boolean> {
  const hash = await salonCodeHash();
  if (!hash || sha256(code.trim()) !== hash) return false;
  (await cookies()).set(DEVICE, deviceMark(hash), { ...cookieOpts, maxAge: 365 * 86400 });
  return true;
}

export async function createSession(staffId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600000);
  await db.insert(sessions).values({ tokenHash: sha256(token), staffId, expiresAt });
  (await cookies()).set(COOKIE, token, { ...cookieOpts, expires: expiresAt });
}
export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

export const currentStaff = cache(async (): Promise<Me | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db.select({ id: staff.id, name: staff.name, role: staff.role, locale: staff.locale, color: staff.color })
    .from(sessions).innerJoin(staff, eq(staff.id, sessions.staffId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(staff.active, true))).limit(1);
  return row ?? null;
});
export async function requireStaff(): Promise<Me> {
  const me = await currentStaff();
  if (!me) redirect("/login");
  return me;
}
export async function requireDesk(): Promise<Me> {
  const me = await requireStaff();
  if (!isDesk(me.role)) redirect("/agenda");
  return me;
}
export async function requireAdmin(): Promise<Me> {
  const me = await requireStaff();
  if (!isAdmin(me.role)) redirect("/agenda");
  return me;
}

/** Checks a PIN with a lockout after repeated failures. Returns "ok", "bad" or "locked". */
export async function checkPin(staffId: string, pin: string): Promise<"ok" | "bad" | "locked"> {
  const [s] = await db.select().from(staff).where(and(eq(staff.id, staffId), eq(staff.active, true))).limit(1);
  if (!s) return "bad";
  if (s.lockedUntil && s.lockedUntil > new Date()) return "locked";
  if (await verifyPassword(pin, s.pinHash)) {
    if (s.failedPins) await db.update(staff).set({ failedPins: 0, lockedUntil: null }).where(eq(staff.id, s.id));
    return "ok";
  }
  const failed = s.failedPins + 1;
  const lock = failed >= MAX_PIN_TRIES;
  // Each new block within a day lasts longer: 5 minutes, 30 minutes, 2 hours, then 12 hours.
  // Guessing a 4-digit PIN this way would take months instead of days.
  let minutes = LOCK_MINUTES;
  if (lock) {
    const key = `locks:${s.id}`;
    const [t] = await db.select().from(throttle).where(eq(throttle.key, key));
    const recent = t && Date.now() - t.windowStart.getTime() < 86400000 ? t.count : 0;
    minutes = [5, 30, 120, 720][Math.min(recent, 3)];
    await db.insert(throttle).values({ key, count: recent + 1, windowStart: recent ? t!.windowStart : new Date(), lockedUntil: null })
      .onDuplicateKeyUpdate({ set: { count: recent + 1, windowStart: recent ? t!.windowStart : new Date() } });
  }
  await db.update(staff).set({ failedPins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + minutes * 60000) : null }).where(eq(staff.id, s.id));
  return lock ? "locked" : "bad";
}
