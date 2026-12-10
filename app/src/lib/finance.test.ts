import { describe, expect, it } from "vitest";
import {
  contractValue, csv, dh, linesTotal, nextStatus, parseAmount, parseBordereau, poSummary, prorataTable, quantityDetail, statementLines, suggestedDeductions, ttc,
  type Amendment, type Po, type PoLine, type Statement,
} from "./finance";

const po: Po = { id: "po1", orgId: "ems", amountHt: 400000, vatRate: 20, retentionPct: 10, proratePct: 1.5 };
const am = (amountHt: number, status: Amendment["status"]): Amendment => ({ poId: "po1", amountHt, status });
const st = (number: number, cumulativeHt: number, status: Statement["status"], d: Partial<Statement> = {}): Statement =>
  ({ id: `s${number}`, poId: "po1", number, cumulativeHt, retentionHt: 0, prorataHt: 0, advanceHt: 0, penaltiesHt: 0, status, ...d });

describe("marché", () => {
  it("un avenant ne compte qu'une fois validé ou signé", () => {
    const c = contractValue(po, [am(30000, "signe"), am(-10000, "valide"), am(50000, "propose")]);
    expect(c.current).toBe(420000);
    expect(c.proposed).toBe(50000);
  });
});

describe("décomptes", () => {
  it("le montant d'un décompte est le cumul moins le cumul précédent", () => {
    const lines = statementLines([st(2, 250000, "recu"), st(1, 100000, "paye")]);
    expect(lines.map((l) => l.period)).toEqual([100000, 150000]);
  });
  it("net à payer = période − retenue de garantie − prorata − avance − pénalités", () => {
    const [l] = statementLines([st(1, 100000, "recu", { retentionHt: 10000, prorataHt: 1500, advanceHt: 5000, penaltiesHt: 500 })]);
    expect(l.net).toBe(83000);
  });
  it("propose les retenues d'après les taux du bon de commande", () => {
    expect(suggestedDeductions(po, 150000, 500)).toEqual({ retentionHt: 15000, prorataHt: 0, trcHt: 500 });
    expect(suggestedDeductions(po, 300, 500)).toEqual({ retentionHt: 30, prorataHt: 0, trcHt: 270 });
    expect(suggestedDeductions(po, -20000, 500)).toEqual({ retentionHt: 0, prorataHt: 0, trcHt: 0 });
  });
  it("les étapes se suivent : reçu → vérifié → validé → facturé → payé", () => {
    expect(nextStatus("recu")).toBe("verifie");
    expect(nextStatus("valide")).toBe("facture");
    expect(nextStatus("paye")).toBe(null);
  });
});

describe("situation d'un bon de commande", () => {
  const s = poSummary(po, [am(20000, "signe")], [
    st(1, 100000, "paye", { retentionHt: 10000 }), st(2, 250000, "valide", { retentionHt: 15000 }), st(3, 300000, "recu", { retentionHt: 5000 }),
  ]);
  it("décompté = dernier cumul, rapporté au marché actuel", () => {
    expect(s.billed).toBe(300000);
    expect(Math.round(s.billedPct)).toBe(71);
    expect(s.remaining).toBe(120000);
  });
  it("distingue payé, validé à payer et en attente de validation", () => {
    expect(s.paid).toBe(90000);
    expect(s.toPay).toBe(135000);
    expect(s.pending).toBe(45000);
    expect(s.retention).toBe(30000);
  });
});

describe("compte prorata et TRC", () => {
  // Chiffres du tableau « Carrefour Market Mhamid — prorata et TRC ».
  const ttcs = [604205.88, 230502.36, 23316, 1184352, 566171.86, 436399.73, 1108612.58, 91200, 716065.68, 200500];
  it("prorata = 2 % du marché TTC", () => {
    const s = poSummary({ ...po, amountHt: 503504.9, vatRate: 20, proratePct: 2 }, [], []);
    expect(s.contractTtc).toBe(604205.88);
    expect(s.prorataDue).toBe(12084.12);
  });
  it("la TRC se répartit selon le poids de chaque marché, sans écart d'arrondi sur le total", () => {
    const t = prorataTable(ttcs.map((ttc, i) => ({ id: String(i), ttc, prorataDue: 0, trcDeducted: 0 })), 4396.96);
    expect(t[0].trcShare).toBe(514.73);
    expect(t[3].trcShare).toBe(1008.96);
    expect(Math.round(t.reduce((n, r) => n + r.trcShare, 0) * 100) / 100).toBe(4396.96);
  });
  it("la TRC déjà déduite sur les décomptes diminue le reste à déduire", () => {
    const t = prorataTable([{ id: "a", ttc: 100, prorataDue: 2, trcDeducted: 30 }], 50);
    expect(t[0].trcRemaining).toBe(20);
  });
  it("un décompte déduit la TRC du net à payer", () => {
    expect(statementLines([st(1, 10000, "recu", { retentionHt: 1000, trcHt: 200 })])[0].net).toBe(8800);
  });
});

describe("affichage", () => {
  it("formate les montants à la française et calcule le TTC", () => {
    expect(dh(1234567.5)).toBe("1 234 567,50");
    expect(ttc(100000, 20)).toBe(120000);
  });
});

describe("retenue de garantie", () => {
  const sts = [st(1, 200000, "paye", { retentionHt: 20000 }), st(2, 400000, "paye", { retentionHt: 20000, isFinal: true })];
  it("reste détenue tant qu'elle n'est pas libérée", () => {
    const s = poSummary(po, [], sts);
    expect(s.retentionHeld).toBe(40000);
    expect(s.paid).toBe(360000);
    expect(s.final?.number).toBe(2);
  });
  it("libérée : elle devient à payer, puis payée", () => {
    const released = poSummary({ ...po, retentionReleasedHt: 40000 }, [], sts);
    expect(released.retentionHeld).toBe(0);
    expect(released.toPay).toBe(40000);
    const paid = poSummary({ ...po, retentionReleasedHt: 40000, retentionPaidOn: "2027-12-24" }, [], sts);
    expect(paid.toPay).toBe(0);
    expect(paid.paid).toBe(400000);
  });
  it("on ne libère jamais plus que ce qui a été retenu", () => {
    expect(poSummary({ ...po, retentionReleasedHt: 99999 }, [], sts).retentionReleased).toBe(40000);
  });
});

describe("bordereau de prix", () => {
  const lines: PoLine[] = [
    { id: "a", sort: 0, ref: "1.1", label: "Chemin de câbles", unit: "ml", qty: 200, unitPrice: 150 },
    { id: "b", sort: 1, ref: "1.2", label: "Tableau divisionnaire", unit: "U", qty: 4, unitPrice: 12500 },
  ];
  it("le montant du marché est la somme quantité × prix unitaire", () => {
    expect(linesTotal(lines)).toBe(80000);
  });
  it("détaille cumul, précédent et période par ligne, et signale un dépassement", () => {
    const d = quantityDetail(lines, new Map([["a", 230], ["b", 2]]), new Map([["a", 100]]));
    expect(d[0]).toMatchObject({ cumAmount: 34500, prevAmount: 15000, periodAmount: 19500, periodQty: 130, over: true });
    expect(d[1]).toMatchObject({ cumAmount: 25000, periodAmount: 25000, over: false });
    expect(Math.round(d[1].progressPct)).toBe(50);
  });
  it("lit les nombres saisis à la française", () => {
    expect(parseAmount("1 234,50")).toBe(1234.5);
    expect(parseAmount("1.234,50")).toBe(1234.5);
    expect(parseAmount("12,500.00 DH")).toBe(12500);
    expect(parseAmount("ml")).toBe(null);
  });
  it("importe un bordereau collé depuis Excel et écarte titres et totaux", () => {
    const pasted = ["N°\tDésignation\tU\tQté\tPU\tMontant", "1\tÉLECTRICITÉ", "1.1\tChemin de câbles 200 mm\tml\t200\t150,00\t30 000,00",
      "1.2\tTableau divisionnaire\tU\t4\t12 500,00\t50 000,00", "\tTOTAL HT\t\t\t\t80 000,00"].join("\n");
    const r = parseBordereau(pasted);
    expect(r.lines).toEqual([
      { ref: "1.1", label: "Chemin de câbles 200 mm", unit: "ml", qty: 200, unitPrice: 150 },
      { ref: "1.2", label: "Tableau divisionnaire", unit: "U", qty: 4, unitPrice: 12500 },
    ]);
    expect(r.skipped).toBe(3);
  });
  it("accepte aussi des points-virgules et l'absence de numéro", () => {
    expect(parseBordereau("Peinture murs;m²;350,5;45").lines).toEqual([{ ref: null, label: "Peinture murs", unit: "m²", qty: 350.5, unitPrice: 45 }]);
  });
});

describe("export tableur", () => {
  it("point-virgule, virgule décimale et guillemets pour Excel en français", () => {
    expect(csv([["Désignation; détail", 1234.5, null]])).toBe('\ufeff"Désignation; détail";1234,5;\r\n');
  });
});
