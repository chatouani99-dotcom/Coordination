import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, isConnectionError } from "@/db";
import { auditLog, clients, errorLog } from "@/db/schema";
import { currentStaff, type Me } from "./auth";
import { newId } from "./crypto";
import { parseMad } from "./format";
import { isAdmin, isDesk } from "./policy";

// Shared by every server action file: who may call, refusals the person can act on, the audit trail.
export type Result = { error?: string; ok?: boolean; id?: number | string };
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A refusal the user can act on; anything else is a bug and surfaces as a generic error. */
export class Refused extends Error {}
export const refuse = (msg: string): never => { throw new Refused(msg); };

export async function run(fn: (me: Me) => Promise<Result | void>, who: "any" | "desk" | "admin" = "any", place = "action"): Promise<Result> {
  let me: Me | null;
  try { me = await currentStaff(); }
  catch (e) { await logError(`${place}:session`, e); return { error: "Something went wrong. Nothing was saved: try again." }; }
  if (!me) return { error: "Session expired. Sign in again." };
  if ((who === "desk" && !isDesk(me.role)) || (who === "admin" && !isAdmin(me.role))) return { error: "Not allowed." };
  return guarded(() => fn(me), place, me.id);
}
/** Failures that leave nothing half-done and are gone a moment later: a dropped connection, two people touching the same rows. */
const transient = (e: unknown) => isConnectionError(e) || ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes((e as { code?: string })?.code ?? "");

export async function logError(place: string, e: unknown, staffId: string | null = null) {
  const err = e as { message?: string; stack?: string; code?: string };
  console.error(`[${place}]`, e);
  try { await db.insert(errorLog).values({ id: newId(), place: place.slice(0, 80), message: `${err?.code ? err.code + ": " : ""}${err?.message ?? String(e)}`.slice(0, 600), detail: err?.stack?.slice(0, 4000) ?? null, staffId }); }
  catch { /* the log must never be the reason something fails */ }
}

/**
 * Runs an action so the person always gets an answer on the page they are on:
 * a refusal they can act on, or "try again" — never a blank error screen, and never a silent loss.
 * `place` names the action in the error log. Also used without a signed-in person (public booking).
 */
export async function guarded(fn: () => Promise<Result | void>, place = "action", staffId: string | null = null): Promise<Result> {
  for (let attempt = 0; ; attempt++) {
    try { return (await fn()) ?? { ok: true }; }
    catch (e) {
      if (e instanceof Refused) return { error: e.message };
      if (e instanceof z.ZodError) return { error: "Check the fields." };
      // Every write here happens inside one transaction, so a transient failure changed nothing: do it once more.
      if (attempt === 0 && transient(e)) { await new Promise((r) => setTimeout(r, 150)); continue; }
      await logError(place, e, staffId);
      return { error: "Something went wrong. Nothing was saved: try again." };
    }
  }
}
export const audit = (tx: Tx | typeof db, staffId: string | null, action: string, entity: string, entityId: string | number, data?: unknown) =>
  tx.insert(auditLog).values({ id: newId(), staffId, action, entity, entityId: String(entityId), data: data ?? null });

export const money = z.string().transform((s, ctx) => { const v = parseMad(s); if (v === null) { ctx.addIssue({ code: "custom", message: "amount" }); return z.NEVER; } return v; });
export const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
export const flag = z.string().optional().transform((v) => v === "on" || v === "1");
export const phone = z.string().trim().max(40).transform((v) => v.replace(/[^\d+]/g, "") || null);

/** Finds the client by phone, or creates one; without a phone there is no client record, only a name. */
export async function upsertClient(tx: Tx, name: string, phoneNumber: string | null): Promise<string | null> {
  if (!phoneNumber) return null;
  const [c] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.phone, phoneNumber)).limit(1);
  if (c) return c.id;
  const id = newId();
  await tx.insert(clients).values({ id, name, phone: phoneNumber });
  return id;
}
