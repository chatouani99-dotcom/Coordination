import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { amendments, lots, organizations, poLines, projects, purchaseOrders, statementLines, statements } from "@/db/schema";
import { fmtDate } from "@/components/ui";
import { csv, dh, poSummary, quantityDetail, round2, ttc } from "./finance";
import { M, RED, bottom, finish, heading, newDoc, table } from "./reports";

// Décomptes : toujours rédigés en français.
const STATUS = { recu: "Reçu", verifie: "Vérifié par CHATTAL", valide: "Validé par le maître d'ouvrage", facture: "Facturé", paye: "Payé" } as const;
const qty = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(n).replace(/[  ]/g, " ");

/** Tout ce qu'il faut pour éditer un décompte. Null si le décompte n'appartient pas au site demandé. */
export async function statementData(projectId: string, statementId: string) {
  const [st] = await db.select().from(statements).where(eq(statements.id, statementId)).limit(1);
  if (!st || st.projectId !== projectId) return null;
  const [[po], [project]] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.id, st.poId)).limit(1),
    db.select().from(projects).where(eq(projects.id, projectId)).limit(1),
  ]);
  const [[org], lotRow, ams, sts, lines] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, po.orgId)).limit(1),
    po.lotId ? db.select().from(lots).where(eq(lots.id, po.lotId)).limit(1) : Promise.resolve([]),
    db.select().from(amendments).where(eq(amendments.poId, po.id)),
    db.select().from(statements).where(eq(statements.poId, po.id)),
    db.select().from(poLines).where(eq(poLines.poId, po.id)).orderBy(asc(poLines.sort)),
  ]);
  const upTo = sts.filter((s) => s.number <= st.number);
  const summary = poSummary(po, ams, upTo);
  const line = summary.lines.find((l) => l.id === st.id)!;
  const prev = upTo.filter((s) => s.number < st.number).sort((a, b) => b.number - a.number)[0];
  const qs = await db.select().from(statementLines).where(inArray(statementLines.statementId, [st.id, ...(prev ? [prev.id] : [])]));
  const mapOf = (id?: string) => new Map(qs.filter((q) => q.statementId === id).map((q) => [q.poLineId, q.cumulativeQty]));
  const cum = mapOf(st.id);
  const detail = cum.size ? quantityDetail(lines, cum, mapOf(prev?.id)) : [];
  const title = st.isFinal ? "Décompte général et définitif" : `Décompte provisoire n° ${st.number}`;
  return { st, po, project, org, lot: lotRow[0] ?? null, summary, line, detail, title, prevOffLines: prev?.offLinesHt ?? 0 };
}
type Data = NonNullable<Awaited<ReturnType<typeof statementData>>>;

/** Récapitulatif chiffré d'un décompte, commun au PDF et à l'export tableur. */
function recap(d: Data): [string, number, boolean?][] {
  const { line: l, po, summary: s, st } = d;
  const rows: [string, number, boolean?][] = [
    ["Montant du bon de commande HT", s.contract.initial],
    ...(s.contract.approved ? [["Avenants validés HT", s.contract.approved] as [string, number]] : []),
    ["Montant du marché HT", s.contract.current, true],
    ["Travaux réalisés — cumul HT", l.cumulativeHt],
    ["Décomptes précédents HT", -l.previous],
    ["Travaux de la période HT", l.period, true],
    ...(l.retentionHt ? [[`Retenue de garantie (${po.retentionPct} %)`, -l.retentionHt] as [string, number]] : []),
    ...(l.trcHt ? [["Assurance tous risques chantier (TRC)", -l.trcHt] as [string, number]] : []),
    ...(l.prorataHt ? [[`Compte prorata (${po.proratePct} %)`, -l.prorataHt] as [string, number]] : []),
    ...(l.advanceHt ? [["Remboursement d'avance", -l.advanceHt] as [string, number]] : []),
    ...(l.penaltiesHt ? [["Pénalités", -l.penaltiesHt] as [string, number]] : []),
    ["Net à payer HT", l.net, true],
    [`TVA ${po.vatRate} %`, round2(ttc(l.net, po.vatRate) - l.net)],
    ["Net à payer TTC", ttc(l.net, po.vatRate), true],
  ];
  if (st.isFinal) rows.push(
    ["Écart avec le marché HT", s.remaining],
    ["Retenue de garantie cumulée, à libérer HT", s.retention, true],
  );
  return rows;
}

export async function statementPdf(d: Data): Promise<Buffer> {
  const { st, po, project, org, lot, detail } = d;
  const { doc, done } = newDoc(detail.length ? "landscape" : "portrait", d.title, `${project.name} — ${org.name}`);
  const W = doc.page.width - 2 * M;
  // Cartouche
  const info: [string, string][] = [
    ["Projet", project.name], ["Entreprise", org.name], ["Lot", lot?.name ?? "—"],
    ["Bon de commande", [po.number ? `n° ${po.number}` : null, po.orderDate ? `du ${fmtDate(po.orderDate)}` : null].filter(Boolean).join(" ") || "—"],
    ["Date du décompte", fmtDate(st.statementDate)], ["Situation", STATUS[st.status]],
  ];
  const colW = W / 3, y0 = doc.y;
  info.forEach(([k, v], i) => {
    const x = M + (i % 3) * colW, y = y0 + Math.floor(i / 3) * 28;
    doc.font("Helvetica").fontSize(7.5).fillColor("#6c6567").text(k.toUpperCase(), x, y, { width: colW - 8, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#1d1a1b").text(v, x, y + 10, { width: colW - 8, lineBreak: false, ellipsis: true });
  });
  doc.y = y0 + 60; doc.x = M;
  if (po.object) doc.font("Helvetica").fontSize(9).text(`Objet : ${po.object}`, M, doc.y, { width: W }).moveDown(0.4);

  if (detail.length) {
    heading(doc, "Détail des quantités");
    const rows = detail.map((l) => [l.ref ?? "", l.label, l.unit ?? "", qty(l.qty), dh(l.unitPrice), dh(l.marketAmount), qty(l.prevQty), qty(l.periodQty), qty(l.cumQty) + (l.over ? " *" : ""), dh(l.cumAmount), `${Math.round(l.progressPct)} %`]);
    const tot = (pick: (l: (typeof detail)[number]) => number) => dh(round2(detail.reduce((n, l) => n + pick(l), 0)));
    if (st.offLinesHt) rows.push(["", "Travaux hors bordereau", "", "", "", "", "", "", "", dh(st.offLinesHt), ""]);
    rows.push(["", "TOTAL HT", "", "", "", tot((l) => l.marketAmount), "", "", "", dh(d.line.cumulativeHt), ""]);
    const r = "right" as const;
    table(doc, [
      { label: "N°", w: 5 }, { label: "Désignation", w: 27 }, { label: "U", w: 4 }, { label: "Qté marché", w: 9, align: r }, { label: "P.U. HT", w: 8, align: r },
      { label: "Mt marché", w: 10, align: r }, { label: "Qté préc.", w: 8, align: r }, { label: "Qté pér.", w: 8, align: r }, { label: "Qté cumul", w: 9, align: r },
      { label: "Mt cumulé", w: 10, align: r, bold: true }, { label: "%", w: 5, align: r },
    ], rows);
    if (detail.some((l) => l.over)) doc.moveDown(0.3).font("Helvetica").fontSize(7.5).fillColor("#6c6567").text("* Quantité cumulée supérieure à la quantité du marché.", M).fillColor("#1d1a1b");
  }

  // Récapitulatif : colonne de droite, lignes fortes soulignées.
  const lines = recap(d), boxW = Math.min(W, 330), bx = M + W - boxW;
  if (doc.y + lines.length * 15 + 40 > bottom(doc)) doc.addPage();
  heading(doc, "Récapitulatif (DH)");
  for (const [label, v, strong] of lines) {
    const y = doc.y;
    if (strong) doc.rect(bx, y - 2, boxW, 15).fill("#f4f1f1");
    doc.fillColor(label.startsWith("Net à payer TTC") ? RED : "#1d1a1b").font(strong ? "Helvetica-Bold" : "Helvetica").fontSize(9.5);
    doc.text(label, bx + 6, y + 1, { width: boxW - 120, lineBreak: false });
    doc.text(dh(v), bx + boxW - 116, y + 1, { width: 110, align: "right", lineBreak: false });
    doc.y = y + 15;
  }
  doc.fillColor("#1d1a1b").x = M;
  if (st.isFinal) {
    doc.moveDown(0.6).font("Helvetica").fontSize(8.5).text(
      "Le présent décompte général et définitif arrête les comptes du marché. La retenue de garantie reste due à l'entreprise et lui sera restituée à sa libération.", M, doc.y, { width: W });
  }
  if (st.note) doc.moveDown(0.5).font("Helvetica").fontSize(9).text(`Observations : ${st.note}`, M, doc.y, { width: W });

  // Visas
  if (doc.y + 72 > bottom(doc)) doc.addPage();
  const sy = doc.y + 10, sw = (W - 20) / 3;
  ["L'entreprise", "CHATTAL Ingénierie & Coordination", "Le maître d'ouvrage"].forEach((who, i) => {
    const x = M + i * (sw + 10);
    doc.rect(x, sy, sw, 58).lineWidth(0.6).strokeColor("#d9d2d3").stroke();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#1d1a1b").text(who, x + 6, sy + 6, { width: sw - 12, lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor("#6c6567").text("Date, cachet et signature", x + 6, sy + 18, { width: sw - 12, lineBreak: false });
  });
  finish(doc, `CHATTAL Ingénierie & Coordination — ${d.title} — ${project.name} — ${org.name}`);
  return done;
}

/** Le même décompte pour Excel : détail des quantités puis récapitulatif. */
export function statementCsv(d: Data): string {
  const { st, po, project, org, lot, detail } = d;
  const rows: (string | number | null)[][] = [
    [d.title], ["Projet", project.name], ["Entreprise", org.name], ["Lot", lot?.name ?? ""], ["Bon de commande", po.number ?? ""],
    ["Date du décompte", fmtDate(st.statementDate)], ["Situation", STATUS[st.status]], [],
  ];
  if (detail.length) {
    rows.push(["N°", "Désignation", "Unité", "Qté marché", "P.U. HT", "Montant marché", "Qté précédente", "Qté période", "Qté cumulée", "Montant précédent", "Montant période", "Montant cumulé", "% réalisé"]);
    for (const l of detail) rows.push([l.ref, l.label, l.unit, l.qty, l.unitPrice, l.marketAmount, l.prevQty, l.periodQty, l.cumQty, l.prevAmount, l.periodAmount, l.cumAmount, Math.round(l.progressPct)]);
    if (st.offLinesHt) rows.push([null, "Travaux hors bordereau", null, null, null, null, null, null, null, d.prevOffLines, round2(st.offLinesHt - d.prevOffLines), st.offLinesHt, null]);
    rows.push([]);
  }
  rows.push(["Récapitulatif", "Montant (DH)"]);
  for (const [label, v] of recap(d)) rows.push([label, v]);
  return csv(rows);
}

/** Situation financière d'un site pour Excel : une ligne par décompte, tous bons de commande confondus. */
export async function siteFinanceCsv(projectId: string): Promise<string> {
  const [pos, ams, sts, orgs, ls] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.projectId, projectId)).orderBy(asc(purchaseOrders.createdAt)),
    db.select().from(amendments).where(eq(amendments.projectId, projectId)),
    db.select().from(statements).where(eq(statements.projectId, projectId)),
    db.select().from(organizations), db.select().from(lots).where(eq(lots.projectId, projectId)),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name])), lotName = new Map(ls.map((l) => [l.id, l.name]));
  const rows: (string | number | null)[][] = [[
    "Entreprise", "Lot", "Bon de commande", "Marché HT", "Décompte", "Date", "Cumul HT", "Période HT", "Retenue de garantie", "TRC", "Pénalités", "Net HT", "Net TTC", "Situation", "Payé le",
  ]];
  for (const po of pos) {
    const s = poSummary(po, ams, sts);
    const head = [orgName.get(po.orgId) ?? "", po.lotId ? lotName.get(po.lotId) ?? "" : "", po.number ?? "", s.contract.current];
    if (!s.lines.length) rows.push([...head, "Aucun décompte"]);
    for (const l of s.lines) {
      const st = sts.find((x) => x.id === l.id)!;
      rows.push([...head, st.isFinal ? `Définitif n° ${l.number}` : `n° ${l.number}`, fmtDate(st.statementDate), l.cumulativeHt, l.period, l.retentionHt, l.trcHt ?? 0, l.penaltiesHt, l.net, ttc(l.net, po.vatRate), STATUS[l.status], st.paidOn ? fmtDate(st.paidOn) : ""]);
    }
    if (s.retentionReleased) rows.push([...head, "Retenue de garantie libérée", po.retentionReleasedOn ? fmtDate(po.retentionReleasedOn) : "", null, null, -s.retentionReleased, null, null, s.retentionReleased, ttc(s.retentionReleased, po.vatRate), po.retentionPaidOn ? "Payé" : "À payer", po.retentionPaidOn ? fmtDate(po.retentionPaidOn) : ""]);
  }
  return csv(rows);
}
