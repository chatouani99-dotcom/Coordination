import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { amendments, lots, purchaseOrders, statements, tasks } from "@/db/schema";
import { poSummary, round2 } from "./finance";
import { lotStats, today } from "./progress";

/** Totaux financiers d'un ou plusieurs sites. À n'appeler que pour un utilisateur du pilotage. */
export async function financeTotals(projectIds: string[]) {
  if (!projectIds.length) return { contract: 0, billed: 0, paid: 0, toPay: 0, count: 0 };
  const [pos, ams, sts] = await Promise.all([
    db.select().from(purchaseOrders).where(inArray(purchaseOrders.projectId, projectIds)),
    db.select().from(amendments).where(inArray(amendments.projectId, projectIds)),
    db.select().from(statements).where(inArray(statements.projectId, projectIds)),
  ]);
  const rows = pos.map((po) => poSummary(po, ams, sts));
  const sum = (pick: (r: (typeof rows)[number]) => number) => round2(rows.reduce((n, r) => n + pick(r), 0));
  return { contract: sum((r) => r.contract.current), billed: sum((r) => r.billed), paid: sum((r) => r.paid), toPay: sum((r) => r.toPay), count: pos.length };
}

/** Résumé pour la tuile du site : part décomptée, montant à payer, et alerte si un intervenant est payé en avance sur ses travaux. */
export async function siteFinance(projectId: string) {
  const [pos, ams, sts, ls, tk] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.projectId, projectId)).orderBy(asc(purchaseOrders.createdAt)),
    db.select().from(amendments).where(eq(amendments.projectId, projectId)),
    db.select().from(statements).where(eq(statements.projectId, projectId)),
    db.select().from(lots).where(eq(lots.projectId, projectId)), db.select().from(tasks).where(eq(tasks.projectId, projectId)),
  ]);
  const on = today();
  let contract = 0, billed = 0, toPay = 0, ahead = false;
  for (const po of pos) {
    const s = poSummary(po, ams, sts);
    contract += s.contract.current; billed += s.billed; toPay += s.toPay;
    const mine = po.lotId ? ls.filter((l) => l.id === po.lotId) : ls.filter((l) => l.contractorOrgId === po.orgId);
    const work = tk.filter((x) => mine.some((l) => l.id === x.lotId));
    if (work.length && s.billedPct - lotStats(work, on).verified > 10) ahead = true;
  }
  return { contract: round2(contract), billedPct: contract ? (billed / contract) * 100 : 0, toPay: round2(toPay), ahead };
}
