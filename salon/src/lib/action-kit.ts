import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLog, clients } from "@/db/schema";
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

export async function run(fn: (me: Me) => Promise<Result | void>, who: "any" | "desk" | "admin" = "any"): Promise<Result> {
  const me = await currentStaff();
  if (!me) return { error: "Session expired. Sign in again." };
  if ((who === "desk" && !isDesk(me.role)) || (who === "admin" && !isAdmin(me.role))) return { error: "Not allowed." };
  return guarded(() => fn(me));
}
/** For actions without a signed-in person (the public booking page). */
export async function guarded(fn: () => Promise<Result | void>): Promise<Result> {
  try { return (await fn()) ?? { ok: true }; }
  catch (e) {
    if (e instanceof Refused) return { error: e.message };
    if (e instanceof z.ZodError) return { error: "Check the fields." };
    throw e;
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
