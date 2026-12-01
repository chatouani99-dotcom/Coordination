import "server-only";
import { headers } from "next/headers";
import { eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { throttle } from "@/db/schema";

/** The visitor's address as seen by the hosting's proxy. Only used to slow down guessing, never shown. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim().slice(0, 60);
}

/**
 * Counts an attempt. Returns false when the caller must be refused: more than `max` attempts inside
 * `windowSec`, after which the key stays locked for `lockSec`.
 */
export async function allowAttempt(key: string, max: number, windowSec: number, lockSec: number): Promise<boolean> {
  const now = new Date();
  const [row] = await db.select().from(throttle).where(eq(throttle.key, key));
  if (row?.lockedUntil && row.lockedUntil > now) return false;
  if (!row || now.getTime() - row.windowStart.getTime() > windowSec * 1000) {
    await db.insert(throttle).values({ key, count: 1, windowStart: now, lockedUntil: null })
      .onDuplicateKeyUpdate({ set: { count: 1, windowStart: now, lockedUntil: null } });
    return true;
  }
  const count = row.count + 1;
  await db.update(throttle).set({ count, lockedUntil: count > max ? new Date(now.getTime() + lockSec * 1000) : null }).where(eq(throttle.key, key));
  return count <= max;
}
export const clearAttempts = (key: string) => db.delete(throttle).where(eq(throttle.key, key));
export const pruneThrottle = () => db.delete(throttle).where(lt(throttle.windowStart, new Date(Date.now() - 2 * 86400000)));
