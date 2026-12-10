"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  AMENDMENT_STATUS, PO_STATUS, amendments, documentVersions, documents, lots, organizations, poLines, projects, prorataExpenses, purchaseOrders, statementLines, statements,
  type DocCategory,
} from "@/db/schema";
import { loadProject, requireUser, type CurrentUser } from "@/lib/auth";
import { allow, audit, data, flash, gone, optDate, optId, optStr, str } from "@/lib/action-utils";
import { newId } from "@/lib/crypto";
import { linesTotal, nextStatus, parseAmount, parseBordereau, poSummary, prevStatus, prorataTable, round2, statementLines as computeLines, suggestedDeductions } from "@/lib/finance";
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
  await syncPo(poId);
  await attach(user, projectId, "bc", poId, formFiles(fd, "files"), "marche");
  await audit(user.userId, projectId, "purchase_order", poId, given ? "update" : "create", { orgId: v.orgId, amountHt: v.amountHt });
  revalidatePath(`/sites/${projectId}`, "layout");
  await flash("saved");
  redirect(home(projectId, poId));
}

async function loadPo(user: CurrentUser, poId: string) {
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).limit(1);
  if (!po) return gone();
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
  await flash("deleted");
  redirect(home(po.projectId));
}

// ---------------------------------------------------------------- Bordereau de prix
const qtyOf = (raw: FormDataEntryValue | null) => Math.max(0, Math.round((parseAmount(String(raw ?? "")) ?? 0) * 1000) / 1000);

/**
 * Remet d'aplomb les montants qui découlent du bordereau : le montant du bon de commande (somme des lignes)
 * et le cumul des décomptes saisis en quantités (quantités × prix unitaires + travaux hors bordereau).
 */
async function syncPo(poId: string) {
  const lines = await db.select().from(poLines).where(eq(poLines.poId, poId));
  if (!lines.length) return;
  await db.update(purchaseOrders).set({ amountHt: linesTotal(lines) }).where(eq(purchaseOrders.id, poId));
  const sts = await db.select().from(statements).where(eq(statements.poId, poId));
  if (!sts.length) return;
  const qs = await db.select().from(statementLines).where(inArray(statementLines.statementId, sts.map((s) => s.id)));
  const price = new Map(lines.map((l) => [l.id, l.unitPrice]));
  for (const s of sts) {
    const mine = qs.filter((q) => q.statementId === s.id);
    if (!mine.length) continue; // décompte saisi en montant, avant l'existence du bordereau
    const cumulativeHt = round2(mine.reduce((n, q) => n + round2(q.cumulativeQty * (price.get(q.poLineId) ?? 0)), 0) + s.offLinesHt);
    if (cumulativeHt !== s.cumulativeHt) await db.update(statements).set({ cumulativeHt }).where(eq(statements.id, s.id));
  }
}

/** Ajoute au bordereau les lignes collées depuis Excel. */
export async function importLines(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ poId: z.string().uuid(), text: z.string().max(200_000) }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const { lines, skipped } = parseBordereau(v.text);
  const [{ m }] = await db.select({ m: max(poLines.sort) }).from(poLines).where(eq(poLines.poId, po.id));
  const kept = lines.slice(0, 500);
  if (kept.length) await db.insert(poLines).values(kept.map((l, i) => ({ id: newId(), poId: po.id, projectId: po.projectId, sort: (m ?? -1) + 1 + i, ...l, ref: l.ref?.slice(0, 30) ?? null, unit: l.unit?.slice(0, 20) ?? null })));
  await syncPo(po.id);
  await audit(user.userId, po.projectId, "purchase_order", po.id, "lines_import", { added: kept.length, skipped });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("created");
  redirect(`/sites/${po.projectId}/finances?importe=${kept.length}&ignore=${skipped}#${po.id}`);
}

/** Enregistre tout le bordereau d'un coup : lignes modifiées, lignes supprimées (case cochée) et une ligne ajoutée. */
export async function saveLines(fd: FormData) {
  const user = await requireUser();
  const po = await loadPo(user, z.string().uuid().parse(fd.get("poId")));
  const existing = await db.select().from(poLines).where(eq(poLines.poId, po.id)).orderBy(asc(poLines.sort));
  const read = (k: string) => {
    const label = String(fd.get(`label_${k}`) ?? "").trim().slice(0, 400);
    return {
      label, ref: String(fd.get(`ref_${k}`) ?? "").trim().slice(0, 30) || null, unit: String(fd.get(`unit_${k}`) ?? "").trim().slice(0, 20) || null,
      qty: qtyOf(fd.get(`qty_${k}`)), unitPrice: round2(Math.max(0, parseAmount(String(fd.get(`pu_${k}`) ?? "")) ?? 0)),
    };
  };
  let removed = 0;
  for (const l of existing) {
    if (fd.get(`del_${l.id}`) === "on") { await db.delete(poLines).where(eq(poLines.id, l.id)); removed++; continue; }
    if (!fd.has(`label_${l.id}`)) continue;
    const next = read(l.id);
    if (!next.label) continue;
    if (next.label !== l.label || next.ref !== l.ref || next.unit !== l.unit || next.qty !== l.qty || next.unitPrice !== l.unitPrice) await db.update(poLines).set(next).where(eq(poLines.id, l.id));
  }
  const added = read("new");
  if (added.label) await db.insert(poLines).values({ id: newId(), poId: po.id, projectId: po.projectId, sort: (existing.at(-1)?.sort ?? -1) + 1, ...added });
  await syncPo(po.id);
  await audit(user.userId, po.projectId, "purchase_order", po.id, "lines_update", { removed, added: added.label ? 1 : 0 });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("saved");
  redirect(home(po.projectId, po.id));
}

/** Retenue de garantie : libération (montant et date) puis paiement, une fois le décompte définitif établi. */
export async function saveRetention(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ poId: z.string().uuid(), releasedHt: positive, releasedOn: optDate, paidOn: optDate }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const sts = await db.select().from(statements).where(eq(statements.poId, po.id));
  allow(sts.some((s) => s.isFinal));
  const held = round2(sts.reduce((n, s) => n + s.retentionHt, 0));
  const releasedHt = Math.min(v.releasedHt, held);
  const fields = { retentionReleasedHt: releasedHt, retentionReleasedOn: releasedHt > 0 ? v.releasedOn ?? today() : null, retentionPaidOn: releasedHt > 0 ? v.paidOn : null };
  await db.update(purchaseOrders).set(fields).where(eq(purchaseOrders.id, po.id));
  await audit(user.userId, po.projectId, "purchase_order", po.id, "retention", fields);
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("saved");
  redirect(home(po.projectId, po.id));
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
  await flash("saved");
  redirect(home(po.projectId, poId));
}

export async function deleteAmendment(fd: FormData) {
  const user = await requireUser();
  const amendmentId = z.string().uuid().parse(fd.get("amendmentId"));
  const [a] = await db.select().from(amendments).where(eq(amendments.id, amendmentId)).limit(1);
  if (!a) return gone();
  const po = await loadPo(user, a.poId);
  await db.delete(amendments).where(eq(amendments.id, amendmentId));
  await audit(user.userId, po.projectId, "amendment", amendmentId, "delete", { object: a.object, amountHt: a.amountHt });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("deleted");
  redirect(home(po.projectId, po.id));
}

// ---------------------------------------------------------------- Décomptes
export async function saveStatement(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    poId: z.string().uuid(), statementId: z.string().uuid().optional(), statementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), cumulativeHt: positive.optional(), offLinesHt: optAmount,
    retentionHt: optAmount, prorataHt: optAmount, trcHt: optAmount, advanceHt: optAmount, penaltiesHt: optAmount, isFinal: z.string().optional(), note: optStr(4000),
  }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const existing = await db.select().from(statements).where(eq(statements.poId, po.id));
  const current = v.statementId ? existing.find((s) => s.id === v.statementId) : null;
  allow(!v.statementId || !!current);
  const back = async (code: string): Promise<never> => { await flash("error"); redirect(`/sites/${po.projectId}/finances?erreur=${code}#${po.id}`); };
  // Après le décompte définitif, le marché est soldé : plus de nouveau décompte. Et le définitif est forcément le dernier.
  const lastNumber = Math.max(0, ...existing.map((s) => s.number));
  if (!current && existing.some((s) => s.isFinal)) return back("solde");
  if (v.isFinal === "on" && current && current.number < lastNumber) return back("final");
  // Avec un bordereau, le cumul se calcule : quantités cumulées × prix unitaires, plus les travaux hors bordereau.
  const bordereau = await db.select().from(poLines).where(eq(poLines.poId, po.id));
  const byQty = bordereau.length > 0 && bordereau.some((l) => fd.has(`q_${l.id}`));
  const quantities = byQty ? bordereau.map((l) => ({ poLineId: l.id, cumulativeQty: qtyOf(fd.get(`q_${l.id}`)), unitPrice: l.unitPrice })) : [];
  const offLinesHt = byQty ? v.offLinesHt ?? 0 : 0;
  const cumulativeHt = byQty ? round2(quantities.reduce((n, q) => n + round2(q.cumulativeQty * q.unitPrice), 0) + offLinesHt) : v.cumulativeHt;
  allow(cumulativeHt != null);
  // Le cumul ne peut pas reculer par rapport au décompte précédent.
  const before = computeLines(existing.filter((s) => s.id !== v.statementId && (!current || s.number < current.number)));
  const previous = before.at(-1)?.cumulativeHt ?? 0;
  if (cumulativeHt < previous) return back("cumul");
  // Retenues laissées vides : calculées d'après les taux du bon de commande.
  // Part de TRC restant à déduire pour ce marché : proposée d'office sur un nouveau décompte.
  let trcRemaining = 0;
  if (!current) {
    const [[project], pos, ams, sts] = await Promise.all([
      db.select({ trcTotal: projects.trcTotal }).from(projects).where(eq(projects.id, po.projectId)).limit(1),
      db.select().from(purchaseOrders).where(eq(purchaseOrders.projectId, po.projectId)).orderBy(asc(purchaseOrders.createdAt)),
      db.select().from(amendments).where(eq(amendments.projectId, po.projectId)),
      db.select().from(statements).where(eq(statements.projectId, po.projectId)),
    ]);
    const table = prorataTable(pos.map((p) => { const s = poSummary(p, ams, sts); return { id: p.id, ttc: s.contractTtc, prorataDue: s.prorataDue, trcDeducted: s.trc }; }), project?.trcTotal ?? 0);
    trcRemaining = table.find((r) => r.id === po.id)?.trcRemaining ?? 0;
  }
  const auto = suggestedDeductions(po, cumulativeHt - previous, trcRemaining);
  const fields = {
    statementDate: v.statementDate, cumulativeHt, offLinesHt, isFinal: v.isFinal === "on", note: v.note,
    retentionHt: v.retentionHt ?? (current ? current.retentionHt : auto.retentionHt), prorataHt: v.prorataHt ?? current?.prorataHt ?? 0, trcHt: v.trcHt ?? (current ? current.trcHt : auto.trcHt),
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
  // Un décompte qui n'est plus définitif annule la libération de la retenue de garantie.
  if (current?.isFinal && !fields.isFinal) await db.update(purchaseOrders).set({ retentionReleasedHt: 0, retentionReleasedOn: null, retentionPaidOn: null }).where(eq(purchaseOrders.id, po.id));
  if (byQty) {
    await db.delete(statementLines).where(eq(statementLines.statementId, statementId));
    await db.insert(statementLines).values(quantities.map((q) => ({ statementId: statementId!, poLineId: q.poLineId, cumulativeQty: q.cumulativeQty })));
  }
  await attach(user, po.projectId, "decompte", statementId, formFiles(fd, "files"), "situation");
  await audit(user.userId, po.projectId, "statement", statementId, v.statementId ? "update" : "create", fields);
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("saved");
  redirect(home(po.projectId, po.id));
}

/** Fait avancer (ou reculer) un décompte d'une étape, en datant le passage. */
export async function moveStatement(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ statementId: z.string().uuid(), direction: z.enum(["next", "prev"]) }).parse(data(fd));
  const [s] = await db.select().from(statements).where(eq(statements.id, v.statementId)).limit(1);
  if (!s) return gone();
  const po = await loadPo(user, s.poId);
  const to = v.direction === "next" ? nextStatus(s.status) : prevStatus(s.status);
  if (!to) return gone();
  const on = today();
  const stamp = { verifie: "verifiedOn", valide: "validatedOn", facture: "invoicedOn", paye: "paidOn" } as const;
  // En avançant, on date l'étape atteinte ; en reculant, on efface la date de l'étape quittée.
  const patch = v.direction === "next" ? { [stamp[to as keyof typeof stamp]]: on } : { [stamp[s.status as keyof typeof stamp]]: null };
  await db.update(statements).set({ status: to, statusBy: user.userId, ...patch }).where(eq(statements.id, s.id));
  await audit(user.userId, po.projectId, "statement", s.id, "status", { from: s.status, to });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("saved");
  redirect(home(po.projectId, po.id));
}

export async function deleteStatement(fd: FormData) {
  const user = await requireUser();
  const statementId = z.string().uuid().parse(fd.get("statementId"));
  const [s] = await db.select().from(statements).where(eq(statements.id, statementId)).limit(1);
  if (!s) return gone();
  const po = await loadPo(user, s.poId);
  await db.delete(statements).where(eq(statements.id, statementId));
  // Sans décompte définitif, pas de libération de la retenue de garantie.
  if (s.isFinal) await db.update(purchaseOrders).set({ retentionReleasedHt: 0, retentionReleasedOn: null, retentionPaidOn: null }).where(eq(purchaseOrders.id, po.id));
  await db.delete(documents).where(and(eq(documents.entityType, "decompte"), eq(documents.entityId, statementId)));
  await audit(user.userId, po.projectId, "statement", statementId, "delete", { number: s.number, cumulativeHt: s.cumulativeHt, status: s.status });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("deleted");
  redirect(home(po.projectId, po.id));
}

// ---------------------------------------------------------------- Compte prorata
/** Réglages du site : montant total de l'assurance TRC et entreprise qui tient le compte prorata. */
export async function saveSiteProrata(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ projectId: z.string().uuid(), trcTotal: positive, prorataHolderOrgId: optId }).parse(data(fd));
  await staffOnly(user, v.projectId);
  await db.update(projects).set({ trcTotal: v.trcTotal, prorataHolderOrgId: v.prorataHolderOrgId }).where(eq(projects.id, v.projectId));
  await audit(user.userId, v.projectId, "project", v.projectId, "prorata_settings", { trcTotal: v.trcTotal, holder: v.prorataHolderOrgId });
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
  redirect(home(v.projectId, "prorata"));
}

/** Participation au compte prorata d'un marché : réglée (avec sa date) ou non. */
export async function setProrataPaid(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ poId: z.string().uuid(), paidOn: optDate, paid: z.enum(["oui", "non"]) }).parse(data(fd));
  const po = await loadPo(user, v.poId);
  const prorataPaidOn = v.paid === "oui" ? v.paidOn ?? today() : null;
  await db.update(purchaseOrders).set({ prorataPaidOn }).where(eq(purchaseOrders.id, po.id));
  await audit(user.userId, po.projectId, "purchase_order", po.id, "prorata_paid", { prorataPaidOn });
  revalidatePath(`/sites/${po.projectId}`, "layout");
  await flash("saved");
  redirect(home(po.projectId, "prorata"));
}

export async function saveExpense(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ projectId: z.string().uuid(), label: str(200).min(2), expenseDate: optDate, amountHt: positive }).parse(data(fd));
  await staffOnly(user, v.projectId);
  await db.insert(prorataExpenses).values({ id: newId(), createdBy: user.userId, ...v });
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
  redirect(home(v.projectId, "prorata"));
}

export async function deleteExpense(fd: FormData) {
  const user = await requireUser();
  const expenseId = z.string().uuid().parse(fd.get("expenseId"));
  const [e] = await db.select().from(prorataExpenses).where(eq(prorataExpenses.id, expenseId)).limit(1);
  if (!e) return gone();
  await staffOnly(user, e.projectId);
  await db.delete(prorataExpenses).where(eq(prorataExpenses.id, expenseId));
  await audit(user.userId, e.projectId, "prorata_expense", expenseId, "delete", { label: e.label, amountHt: e.amountHt });
  revalidatePath(`/sites/${e.projectId}`, "layout");
  await flash("deleted");
  redirect(home(e.projectId, "prorata"));
}
