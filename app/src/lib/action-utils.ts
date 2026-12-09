import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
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

/**
 * Sur l'hébergement, le serveur n'écoute pas sur le port qu'il annonce : après une action, Next ne parvient pas à
 * se rappeler lui-même pour préparer la page suivante. On lui indique l'adresse publique du site.
 */
export function siteOrigin() {
  const site = process.env.APP_URL;
  if (process.env.NODE_ENV === "production" && site?.startsWith("https://")) process.env.__NEXT_PRIVATE_ORIGIN = site.replace(/\/$/, "");
}

export type FlashKind = "saved" | "created" | "deleted" | "sent" | "error" | "gone";
/** Message bref affiché une fois à l'écran après une action (« Enregistré », « Supprimé »…). */
export async function flash(kind: FlashKind) {
  siteOrigin();
  (await cookies()).set("cpc_flash", `${kind}.${Date.now().toString(36)}`, { path: "/", maxAge: 30, sameSite: "lax" });
}

/**
 * L'élément visé n'existe plus (déjà supprimé, ou bouton touché deux fois) : pas d'erreur,
 * on revient à la page d'où l'on vient, qui s'affiche à jour, avec un mot d'explication.
 */
export async function gone(): Promise<never> {
  await flash("gone");
  let back = "/";
  try { const ref = (await headers()).get("referer"); if (ref) { const u = new URL(ref); back = u.pathname + u.search; } } catch { /* adresse illisible : accueil */ }
  redirect(back);
}
