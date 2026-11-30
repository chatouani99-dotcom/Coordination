import { z } from "zod";
import { db } from "@/db";
import { auditEvents } from "@/db/schema";

// Outils communs aux actions serveur : validation des champs de formulaire, refus, traçabilité.
export const str = (max = 255) => z.string().trim().max(max);
// Un champ facultatif peut être vide ou absent du formulaire : les deux donnent null.
export const optStr = (max = 255) => str(max).optional().transform((v) => v || null);
export const optDate = z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional().transform((v) => v || null);
export const optId = z.string().uuid().or(z.literal("")).optional().transform((v) => v || null);
export const pct = z.coerce.number().min(0).max(100);
/** Champs texte d'un formulaire ; les fichiers sont lus à part. */
export const data = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));

export class Forbidden extends Error {}
/** Refus net : une action interdite n'a pas d'effet partiel. */
export function allow(ok: boolean): asserts ok { if (!ok) throw new Forbidden("Action non autorisée"); }

export async function audit(actorId: string, projectId: string | null, entity: string, entityId: string, action: string, payload?: unknown) {
  await db.insert(auditEvents).values({ actorId, projectId, entity, entityId, action, data: payload ?? null });
}
