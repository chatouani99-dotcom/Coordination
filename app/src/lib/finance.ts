import type { StatementStatus } from "@/db/schema";

// Calculs financiers d'un site. Tous les montants sont hors taxes ; la TVA ne s'applique qu'à l'affichage.

export type Po = {
  id: string; orgId: string; amountHt: number; vatRate: number; retentionPct: number; proratePct: number;
  retentionReleasedHt?: number; retentionPaidOn?: string | null; prorataPaidOn?: string | null;
};
export type Amendment = { poId: string; amountHt: number; status: "propose" | "valide" | "signe" };
export type Statement = {
  id: string; poId: string; number: number; cumulativeHt: number; retentionHt: number; prorataHt: number; advanceHt: number; penaltiesHt: number;
  status: StatementStatus; isFinal?: boolean; trcHt?: number;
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
    const deductions = round2(s.retentionHt + s.prorataHt + (s.trcHt ?? 0) + s.advanceHt + s.penaltiesHt);
    const line = { ...s, previous, period, deductions, net: round2(period - deductions) };
    previous = s.cumulativeHt;
    return line;
  });
}

/**
 * Retenues proposées pour un nouveau décompte : la retenue de garantie d'après le taux du bon de commande,
 * et ce qui reste à déduire de la part d'assurance TRC (dans la limite de ce que le décompte permet).
 * Le compte prorata n'est pas déduit : il se règle par chèque à l'entreprise qui tient le compte.
 */
export function suggestedDeductions(po: Po, period: number, trcRemaining = 0) {
  const base = Math.max(period, 0);
  const retentionHt = round2((base * po.retentionPct) / 100);
  return { retentionHt, prorataHt: 0, trcHt: round2(Math.max(0, Math.min(trcRemaining, base - retentionHt))) };
}

/** Situation d'un bon de commande : marché, décompté, retenues, dû, payé, reste. */
export function poSummary(po: Po, amendments: Amendment[], statements: Statement[]) {
  const contract = contractValue(po, amendments);
  const lines = statementLines(statements.filter((s) => s.poId === po.id));
  const billed = lines.at(-1)?.cumulativeHt ?? 0; // dernier cumul déclaré
  const sum = (pick: (l: (typeof lines)[number]) => number, min: StatementStatus = "recu") => round2(lines.filter((l) => atLeast(l.status, min)).reduce((n, l) => n + pick(l), 0));
  // Retenue de garantie : retenue sur les décomptes, puis libérée et payée après le décompte définitif.
  const retained = sum((l) => l.retentionHt);
  const released = Math.min(po.retentionReleasedHt ?? 0, retained);
  const releasedPaid = po.retentionPaidOn ? released : 0;
  const paid = round2(sum((l) => l.net, "paye") + releasedPaid);
  const approved = round2(sum((l) => l.net, "valide") + released); // validé par le client ou libéré, payé ou non
  const final = lines.find((l) => l.isFinal) ?? null;
  return {
    contract, lines, billed, final,
    retentionHeld: round2(retained - released), retentionReleased: released, retentionReleasedPaid: releasedPaid,
    billedPct: contract.current > 0 ? (billed / contract.current) * 100 : 0,
    retention: sum((l) => l.retentionHt), prorata: sum((l) => l.prorataHt), trc: sum((l) => l.trcHt ?? 0),
    // Participation au compte prorata : pourcentage du marché TTC.
    contractTtc: ttc(contract.current, po.vatRate), prorataDue: round2((ttc(contract.current, po.vatRate) * po.proratePct) / 100), prorataPaid: !!po.prorataPaidOn, advance: sum((l) => l.advanceHt), penalties: sum((l) => l.penaltiesHt),
    netTotal: sum((l) => l.net), approved, paid,
    toPay: round2(approved - paid), // validé, en attente de paiement
    pending: round2(sum((l) => l.net) - approved), // reçu ou vérifié, pas encore validé
    // Reste à décompter ; après le décompte définitif, c'est l'écart entre le marché et les travaux réellement réalisés.
    remaining: round2(contract.current - billed),
  };
}

/**
 * Compte prorata et assurance TRC d'un site, comme sur le tableau de suivi :
 * chaque marché participe au prorata selon son pourcentage du montant TTC, et porte une part de la TRC
 * proportionnelle à son poids dans le total TTC (la dernière ligne absorbe l'arrondi).
 */
export function prorataTable(pos: { id: string; ttc: number; prorataDue: number; trcDeducted: number }[], trcTotal: number) {
  const total = pos.reduce((n, p) => n + Math.max(p.ttc, 0), 0);
  let given = 0;
  return pos.map((p, i) => {
    const last = i === pos.length - 1;
    const trcShare = total > 0 ? (last ? round2(trcTotal - given) : round2((trcTotal * Math.max(p.ttc, 0)) / total)) : 0;
    given = round2(given + trcShare);
    return { id: p.id, ttc: p.ttc, prorataDue: p.prorataDue, trcShare, trcRemaining: round2(Math.max(0, trcShare - p.trcDeducted)) };
  });
}

const DH = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DH0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
/** « 1 234 567,00 » — espaces insécables remplacés pour un affichage stable. */
export const dh = (n: number, cents = true) => (cents ? DH : DH0).format(n).replace(/[  ]/g, " ");
export const ttc = (ht: number, vatRate: number) => round2(ht * (1 + vatRate / 100));

// ---------------------------------------------------------------- Bordereau de prix et quantités
export type PoLine = { id: string; sort: number; ref: string | null; label: string; unit: string | null; qty: number; unitPrice: number };
export const lineAmount = (qty: number, unitPrice: number) => round2(qty * unitPrice);
export const linesTotal = (lines: PoLine[]) => round2(lines.reduce((n, l) => n + lineAmount(l.qty, l.unitPrice), 0));

/** Détail d'un décompte par ligne : quantités et montants du marché, du cumul, des décomptes précédents et de la période. */
export function quantityDetail(lines: PoLine[], cumulative: Map<string, number>, previous: Map<string, number>) {
  return [...lines].sort((a, b) => a.sort - b.sort).map((l) => {
    const cum = cumulative.get(l.id) ?? 0, prev = previous.get(l.id) ?? 0;
    return {
      ...l, marketAmount: lineAmount(l.qty, l.unitPrice), cumQty: cum, prevQty: prev, periodQty: Math.round((cum - prev) * 1000) / 1000,
      cumAmount: lineAmount(cum, l.unitPrice), prevAmount: lineAmount(prev, l.unitPrice), periodAmount: round2(lineAmount(cum, l.unitPrice) - lineAmount(prev, l.unitPrice)),
      progressPct: l.qty > 0 ? (cum / l.qty) * 100 : 0, over: cum > l.qty + 1e-9, // dépassement de la quantité du marché
    };
  });
}

/** Nombre saisi à la française ou à l'anglaise : « 1 234,50 », « 1234.5 », « 1.234,50 ». Null si ce n'est pas un nombre. */
export function parseAmount(raw: string): number | null {
  let v = raw.replace(/[\s\u00a0\u202f]/g, "").replace(/(DH|MAD|dhs?)$/i, "");
  if (!v || !/^-?[\d.,]+$/.test(v)) return null;
  if (v.includes(",") && v.includes(".")) v = v.lastIndexOf(",") > v.lastIndexOf(".") ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
  else if (v.includes(",")) v = v.replace(",", ".");
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lit un bordereau collé depuis Excel (colonnes séparées par des tabulations ou des points-virgules).
 * Colonnes reconnues : N° ; Désignation ; Unité ; Quantité ; Prix unitaire — le N° et l'unité sont facultatifs,
 * une éventuelle colonne « Montant » à la fin est ignorée. Les lignes sans quantité ni prix (titres, totaux) sont écartées.
 */
export function parseBordereau(text: string): { lines: Omit<PoLine, "id" | "sort">[]; skipped: number } {
  const lines: Omit<PoLine, "id" | "sort">[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const cells = raw.split(raw.includes("\t") ? "\t" : ";").map((c) => c.trim());
    // Les deux premiers nombres rencontrés en fin de ligne sont la quantité et le prix unitaire.
    const numeric = cells.map((c, i) => ({ i, n: parseAmount(c) })).filter((x) => x.n !== null && x.i > 0);
    const text_ = cells.map((c, i) => ({ i, c })).filter((x) => x.c && parseAmount(x.c) === null);
    if (numeric.length < 2 || !text_.length) { skipped++; continue; }
    const [q, p] = numeric;
    const before = text_.filter((x) => x.i < q.i);
    if (!before.length) { skipped++; continue; }
    // Désignation : la cellule de texte la plus longue avant la quantité ; unité : un texte court juste avant la quantité.
    const label = before.reduce((a, b) => (b.c.length > a.c.length ? b : a));
    const unit = before.find((x) => x.i > label.i && x.c.length <= 8)?.c ?? null;
    const ref = cells[0] && cells[0] !== label.c && cells[0].length <= 12 ? cells[0] : null;
    lines.push({ ref, label: label.c.slice(0, 400), unit, qty: q.n!, unitPrice: round2(p.n!) });
  }
  return { lines, skipped };
}

/** Valeur d'une cellule CSV pour Excel en français : point-virgule comme séparateur, virgule décimale. */
export function csv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
