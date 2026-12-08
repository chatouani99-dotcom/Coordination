import type { StatementStatus } from "@/db/schema";

// Calculs financiers d'un site. Tous les montants sont hors taxes ; la TVA ne s'applique qu'à l'affichage.

export type Po = { id: string; orgId: string; amountHt: number; vatRate: number; retentionPct: number; proratePct: number };
export type Amendment = { poId: string; amountHt: number; status: "propose" | "valide" | "signe" };
export type Statement = {
  id: string; poId: string; number: number; cumulativeHt: number; retentionHt: number; prorataHt: number; advanceHt: number; penaltiesHt: number;
  status: StatementStatus;
};

const ORDER: StatementStatus[] = ["recu", "verifie", "valide", "facture", "paye"];
export const atLeast = (s: StatementStatus, min: StatementStatus) => ORDER.indexOf(s) >= ORDER.indexOf(min);
export const nextStatus = (s: StatementStatus): StatementStatus | null => ORDER[ORDER.indexOf(s) + 1] ?? null;
export const prevStatus = (s: StatementStatus): StatementStatus | null => ORDER[ORDER.indexOf(s) - 1] ?? null;
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Marché actuel : bon de commande + avenants validés ou signés. Un avenant seulement proposé ne compte pas encore. */
export function contractValue(po: Po, amendments: Amendment[]) {
  const mine = amendments.filter((a) => a.poId === po.id);
  const approved = mine.filter((a) => a.status !== "propose").reduce((n, a) => n + a.amountHt, 0);
  const proposed = mine.filter((a) => a.status === "propose").reduce((n, a) => n + a.amountHt, 0);
  return { initial: po.amountHt, approved, proposed, current: round2(po.amountHt + approved) };
}

/** Un décompte dans sa série : montant de la période (cumul − cumul précédent), retenues, net à payer. */
export function statementLines(statements: Statement[]) {
  const sorted = [...statements].sort((a, b) => a.number - b.number);
  let previous = 0;
  return sorted.map((s) => {
    const period = round2(s.cumulativeHt - previous);
    const deductions = round2(s.retentionHt + s.prorataHt + s.advanceHt + s.penaltiesHt);
    const line = { ...s, previous, period, deductions, net: round2(period - deductions) };
    previous = s.cumulativeHt;
    return line;
  });
}

/** Retenues proposées pour un nouveau décompte, d'après les taux du bon de commande et le montant de la période. */
export function suggestedDeductions(po: Po, period: number) {
  const base = Math.max(period, 0);
  return { retentionHt: round2((base * po.retentionPct) / 100), prorataHt: round2((base * po.proratePct) / 100) };
}

/** Situation d'un bon de commande : marché, décompté, retenues, dû, payé, reste. */
export function poSummary(po: Po, amendments: Amendment[], statements: Statement[]) {
  const contract = contractValue(po, amendments);
  const lines = statementLines(statements.filter((s) => s.poId === po.id));
  const billed = lines.at(-1)?.cumulativeHt ?? 0; // dernier cumul déclaré
  const sum = (pick: (l: (typeof lines)[number]) => number, min: StatementStatus = "recu") => round2(lines.filter((l) => atLeast(l.status, min)).reduce((n, l) => n + pick(l), 0));
  const paid = sum((l) => l.net, "paye");
  const approved = sum((l) => l.net, "valide"); // validé par le client, payé ou non
  return {
    contract, lines, billed,
    billedPct: contract.current > 0 ? (billed / contract.current) * 100 : 0,
    retention: sum((l) => l.retentionHt), prorata: sum((l) => l.prorataHt), advance: sum((l) => l.advanceHt), penalties: sum((l) => l.penaltiesHt),
    netTotal: sum((l) => l.net), approved, paid,
    toPay: round2(approved - paid), // validé, en attente de paiement
    pending: round2(sum((l) => l.net) - approved), // reçu ou vérifié, pas encore validé
    remaining: round2(contract.current - billed), // reste à décompter
  };
}

/** Compte prorata : chaque dépense commune est répartie selon le poids de chaque marché dans le total. */
export function prorataShares(pos: { id: string; current: number; deducted: number }[], totalExpenses: number) {
  const total = pos.reduce((n, p) => n + Math.max(p.current, 0), 0);
  return pos.map((p) => {
    const weight = total > 0 ? Math.max(p.current, 0) / total : 0;
    const share = round2(totalExpenses * weight);
    return { id: p.id, weightPct: weight * 100, share, deducted: p.deducted, balance: round2(share - p.deducted) };
  });
}

const DH = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DH0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
/** « 1 234 567,00 » — espaces insécables remplacés pour un affichage stable. */
export const dh = (n: number, cents = true) => (cents ? DH : DH0).format(n).replace(/[  ]/g, " ");
export const ttc = (ht: number, vatRate: number) => round2(ht * (1 + vatRate / 100));
