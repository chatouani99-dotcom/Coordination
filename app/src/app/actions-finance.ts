"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  AMENDMENT_STATUS, PO_STATUS, amendments, documentVersions, documents, lots, organizations, prorataExpenses, purchaseOrders, statements,
  type DocCategory,
} from "@/db/schema";
import { loadProject, requireUser, type CurrentUser } from "@/lib/auth";
import { allow, audit, data, optDate, optId, optStr, str } from "@/lib/action-utils";
import { newId } from "@/lib/crypto";
import { nextStatus, prevStatus, round2, statementLines, suggestedDeductions } from "@/lib/finance";
import { canEditFinances } from "@/lib/policy";
import { today } from "@/lib/progress";
import { UploadError, formFiles, storeFile } from "@/lib/storage";

// Toutes les actions de ce fichier sont réservées au pilotage (CHATTAL et chefs de projet du client).

const amount = z.coerce.number().min(-1e11).max(1e11).transform(round2);
const positive = z.coerce.number().min(0).max(1e11).transform(round2);
/** Champ de montant laissé vide : null, pour distinguer « pas saisi » de « zéro ». */
const optAmount = z.string().trim().optional().transform((v) => (v ? round2(Math.max(0, Number(v.replace(",", ".")) || 0)) : null));
const rate = z.coerce.number().min(0).max(100);

async function staffOnly(user: CurrentUser, projectId: string) {
  const loaded = await loadProject(user, projectId);
  allow(!!loaded && canEditFinances(user, loaded.ctx));
  return loaded.project;
}
const home = (projectId: string, anchor = "") => `/sites/${projectId}/finances${anchor ? `#${anchor}` : ""}`;

/** Pièces jointes d'un bon de commande ou d'un décompte : catégories visibles du seul pilotage. */
async function attach(user: CurrentUser, projectId: string, entityType: string, entityId: string, files: File[], category: DocCategory) {
  for (const file of files) {
    try {
      const stored = await storeFile(projectId, file);
      const documentId = newId();
      await db.insert(documents).values({ id: documentId, projectId, category, title: stored.fileName, entityType, entityId, createdBy: user.userId });
      await db.insert(documentVersions).values({ id: newId(), documentId, uploadedBy: user.userId, ...stored });
    } catch (e) { if (!(e instanceof UploadError)) throw e; }
  }
}

// ---------------------------------------------------------------- Bons de commande
export async function savePo(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), poId: z.string().uuid().optional(), orgId: z.string().uuid(), lotId: optId, number: optStr(60), orderDate: optDate,
    object: optStr(255), amountHt: positive, vatRate: rate, retentionPct: rate, proratePct: rate, status: z.enum(PO_STATUS), notes: optStr(4000),
  }).parse(data(fd));
  await staffOnly(user, v.projectId);
  const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, v.orgId)).limit(1);
  const [lot] = v.lotId ? await db.select({ id: lots.id }).from(lots).where(and(eq(lots.id, v.lotId), eq(lots.projectId, v.projectId))).limit(1) : [null];
  allow(!!org && (!v.lotId || !!lot));
  const { projectId, poId: given, ...fields } = v;
  let poId = given;
  if (poId) {
    await db.update(purchaseOrders).set(fields).where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.projectId, projectId)));
  } else {
    poId = newId();
    await db.insert(purchaseOrders).values({ id: poId, projectId, createdBy: user.userId, ...fields });
  }
  await attach(user, projectId, "bc", poId, formFiles(fd, "files"), "marche");
  await audit(user.userId, projectId, "purchase_order", poId, given ? "update" : "create", { orgId: v.orgId, amountHt: v.amountHt });
  revalidatePath(`/sites/${projectId}`, "layout");
  redirect(home(projectId, poId));
}

async function loadPo(user: CurrentUser, poId: string) {
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).limit(1);
  allow(!!po);
  await staffOnly(user, po.projectId);
  return po;
}

export async function deletePo(fd: FormData) {
  const user = await requireUser();
  const po = await loadPo(user, z.string().uuid().parse(fd.get("poId")));
  const sts = await db.select({ id: statements.id }).from(statements).where(eq(statements.poId, po.id));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.id, po.id));
  for (const [type, ids] of [["bc", [po.id]], ["decompte", sts.map((s) => s.id)]] as const) {
    for (const entityId of ids) await db.delete(documents).where(and(eq(documents.entityType, type), eq(documents.entityId, entityId)));
  }
  await audit(user.userId, po.projectId, "purchase_order", po.id, "delete", { number: po.number, amountHt: po.amountHt, statements: sts.length });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId));
}

// ---------------------------------------------------------------- Avenants
export async function saveAmendment(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    poId: z.string().uuid(), amendmentId: z.string().uuid().optional(), number: optStr(60), amendmentDate: optDate, object: str(255).min(2),
    amountHt: amount, status: z.enum(AMENDMENT_STATUS),
  }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const { poId, amendmentId, ...fields } = v;
  if (amendmentId) await db.update(amendments).set(fields).where(and(eq(amendments.id, amendmentId), eq(amendments.poId, poId)));
  else await db.insert(amendments).values({ id: newId(), poId, projectId: po.projectId, ...fields });
  await audit(user.userId, po.projectId, "amendment", amendmentId ?? poId, amendmentId ? "update" : "create", fields);
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId, poId));
}

export async function deleteAmendment(fd: FormData) {
  const user = await requireUser();
  const amendmentId = z.string().uuid().parse(fd.get("amendmentId"));
  const [a] = await db.select().from(amendments).where(eq(amendments.id, amendmentId)).limit(1);
  allow(!!a);
  const po = await loadPo(user, a.poId);
  await db.delete(amendments).where(eq(amendments.id, amendmentId));
  await audit(user.userId, po.projectId, "amendment", amendmentId, "delete", { object: a.object, amountHt: a.amountHt });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId, po.id));
}

// ---------------------------------------------------------------- Décomptes
export async function saveStatement(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    poId: z.string().uuid(), statementId: z.string().uuid().optional(), statementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), cumulativeHt: positive,
    retentionHt: optAmount, prorataHt: optAmount, advanceHt: optAmount, penaltiesHt: optAmount, isFinal: z.string().optional(), note: optStr(4000),
  }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const existing = await db.select().from(statements).where(eq(statements.poId, po.id));
  const current = v.statementId ? existing.find((s) => s.id === v.statementId) : null;
  allow(!v.statementId || !!current);
  // Le cumul ne peut pas reculer par rapport au décompte précédent.
  const before = statementLines(existing.filter((s) => s.id !== v.statementId && (!current || s.number < current.number)));
  const previous = before.at(-1)?.cumulativeHt ?? 0;
  if (v.cumulativeHt < previous) redirect(`/sites/${po.projectId}/finances?erreur=cumul#${po.id}`);
  // Retenues laissées vides : calculées d'après les taux du bon de commande.
  const auto = suggestedDeductions(po, v.cumulativeHt - previous);
  const fields = {
    statementDate: v.statementDate, cumulativeHt: v.cumulativeHt, isFinal: v.isFinal === "on", note: v.note,
    retentionHt: v.retentionHt ?? (current ? current.retentionHt : auto.retentionHt), prorataHt: v.prorataHt ?? (current ? current.prorataHt : auto.prorataHt),
    advanceHt: v.advanceHt ?? current?.advanceHt ?? 0, penaltiesHt: v.penaltiesHt ?? current?.penaltiesHt ?? 0,
  };
  let statementId = v.statementId;
  if (statementId) {
    await db.update(statements).set(fields).where(eq(statements.id, statementId));
  } else {
    statementId = newId();
    const [{ m }] = await db.select({ m: max(statements.number) }).from(statements).where(eq(statements.poId, po.id));
    await db.insert(statements).values({ id: statementId, poId: po.id, projectId: po.projectId, number: (m ?? 0) + 1, createdBy: user.userId, ...fields });
  }
  await attach(user, po.projectId, "decompte", statementId, formFiles(fd, "files"), "situation");
  await audit(user.userId, po.projectId, "statement", statementId, v.statementId ? "update" : "create", fields);
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId, po.id));
}

/** Fait avancer (ou reculer) un décompte d'une étape, en datant le passage. */
export async function moveStatement(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ statementId: z.string().uuid(), direction: z.enum(["next", "prev"]) }).parse(data(fd));
  const [s] = await db.select().from(statements).where(eq(statements.id, v.statementId)).limit(1);
  allow(!!s);
  const po = await loadPo(user, s.poId);
  const to = v.direction === "next" ? nextStatus(s.status) : prevStatus(s.status);
  allow(!!to);
  const on = today();
  const stamp = { verifie: "verifiedOn", valide: "validatedOn", facture: "invoicedOn", paye: "paidOn" } as const;
  // En avançant, on date l'étape atteinte ; en reculant, on efface la date de l'étape quittée.
  const patch = v.direction === "next" ? { [stamp[to as keyof typeof stamp]]: on } : { [stamp[s.status as keyof typeof stamp]]: null };
  await db.update(statements).set({ status: to, statusBy: user.userId, ...patch }).where(eq(statements.id, s.id));
  await audit(user.userId, po.projectId, "statement", s.id, "status", { from: s.status, to });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId, po.id));
}

export async function deleteStatement(fd: FormData) {
  const user = await requireUser();
  const statementId = z.string().uuid().parse(fd.get("statementId"));
  const [s] = await db.select().from(statements).where(eq(statements.id, statementId)).limit(1);
  allow(!!s);
  const po = await loadPo(user, s.poId);
  await db.delete(statements).where(eq(statements.id, statementId));
  await db.delete(documents).where(and(eq(documents.entityType, "decompte"), eq(documents.entityId, statementId)));
  await audit(user.userId, po.projectId, "statement", statementId, "delete", { number: s.number, cumulativeHt: s.cumulativeHt, status: s.status });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  redirect(home(po.projectId, po.id));
}

// ---------------------------------------------------------------- Compte prorata
export async function saveExpense(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ projectId: z.string().uuid(), label: str(200).min(2), expenseDate: optDate, amountHt: positive }).parse(data(fd));
  await staffOnly(user, v.projectId);
  await db.insert(prorataExpenses).values({ id: newId(), createdBy: user.userId, ...v });
  revalidatePath(`/sites/${v.projectId}`, "layout");
  redirect(home(v.projectId, "prorata"));
}

export async function deleteExpense(fd: FormData) {
  const user = await requireUser();
  const expenseId = z.string().uuid().parse(fd.get("expenseId"));
  const [e] = await db.select().from(prorataExpenses).where(eq(prorataExpenses.id, expenseId)).limit(1);
  allow(!!e);
  await staffOnly(user, e.projectId);
  await db.delete(prorataExpenses).where(eq(prorataExpenses.id, expenseId));
  await audit(user.userId, e.projectId, "prorata_expense", expenseId, "delete", { label: e.label, amountHt: e.amountHt });
  revalidatePath(`/sites/${e.projectId}`, "layout");
  redirect(home(e.projectId, "prorata"));
}
