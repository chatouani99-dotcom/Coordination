import "server-only";
import { PDFDocument } from "@/lib/pdf";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  dailyLogCompanies, dailyLogs, documentVersions, documents, lots, meetingActions, meetingParticipants, meetings, organizations,
  projects, reserves, tasks,
} from "@/db/schema";
import { projectStats, today } from "./progress";
import { readFileSync } from "node:fs";
import { LOGO_PNG } from "./logo";
import { resolveStored } from "./storage";
import { localDate, longDateTime } from "./time";
import { fmtDate } from "@/components/ui";

// Rapports toujours rédigés en français, quelle que soit la langue de l'utilisateur.

export const RED = "#9B2635", INK = "#1d1a1b", GREY = "#6c6567", LINE = "#d9d2d3", SOFT = "#f4f1f1";
const PRIORITY = { normale: "Normale", haute: "Haute", critique: "Critique" } as const;
const ATT = { invite: "Invité", present: "Présent", absent: "Absent", excuse: "Excusé" } as const;
const RES = { ouverte: "Ouverte", en_cours: "En correction", a_verifier: "À vérifier", levee: "Levée" } as const;
const pct = (n: number) => `${Math.round(n)} %`;

export async function siteSnapshot(projectId: string, on = today()) {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const [ls, tk, orgs, res] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, projectId)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(asc(tasks.sort)),
    db.select().from(organizations),
    db.select().from(reserves).where(and(eq(reserves.projectId, projectId), ne(reserves.status, "levee"))),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  return { project, lots: ls, tasks: tk, orgName, openReserves: res, stats: projectStats(ls, tk, on), on };
}

// ---------------------------------------------------------------- Textes (WhatsApp, e-mail)
/** Point d'avancement prêt à coller dans le groupe WhatsApp du site. */
export async function progressWhatsapp(projectId: string): Promise<string> {
  const s = await siteSnapshot(projectId);
  const out = [`*${s.project.name} — Avancement au ${fmtDate(s.on)}*`, `Avancement global : *${pct(s.stats.verified)}*`, ""];
  for (const l of s.lots) {
    const mine = s.tasks.filter((t) => t.lotId === l.id);
    if (!mine.length) continue;
    const st = s.stats.byLot.get(l.id)!;
    out.push(`*${l.name}*${l.contractorOrgId ? ` (${s.orgName.get(l.contractorOrgId)})` : ""} — ${pct(st.verified)}`);
    const done = mine.filter((t) => t.verified >= 100), open = mine.filter((t) => t.verified < 100);
    if (done.length) out.push(`✅ ${done.map((t) => t.title).join(", ")}`);
    for (const t of open) out.push(`▫️ ${t.title} : ${t.verified > 0 ? pct(t.verified) : t.statusNote ?? "à démarrer"}${t.remarks ? ` — reste : ${t.remarks}` : ""}`);
    out.push("");
  }
  if (s.openReserves.length) out.push(`⚠️ ${s.openReserves.length} réserve(s) non levée(s)`);
  return out.join("\n").trim();
}

export async function logWhatsapp(logId: string): Promise<string> {
  const [g] = await db.select().from(dailyLogs).where(eq(dailyLogs.id, logId)).limit(1);
  if (!g) return "";
  const [p] = await db.select().from(projects).where(eq(projects.id, g.projectId)).limit(1);
  const cos = await db.select({ c: dailyLogCompanies, name: organizations.name }).from(dailyLogCompanies)
    .innerJoin(organizations, eq(organizations.id, dailyLogCompanies.orgId)).where(eq(dailyLogCompanies.logId, logId)).orderBy(asc(organizations.name));
  const total = cos.reduce((n, x) => n + x.c.headcount, 0);
  const out = [`*${p.name} — Visite du ${fmtDate(g.logDate)}*`, `Effectif sur site : *${total}*`, ""];
  for (const { c, name } of cos) out.push(`*${name}* (${c.headcount})${c.work ? ` : ${c.work}` : ""}`);
  if (g.summary) out.push("", g.summary);
  if (g.priorities) out.push("", "*Priorités*", g.priorities);
  return out.join("\n").trim();
}

async function meetingData(meetingId: string) {
  const [m] = await db.select().from(meetings).where(eq(meetings.id, meetingId)).limit(1);
  const [p] = await db.select().from(projects).where(eq(projects.id, m.projectId)).limit(1);
  const [parts, actions, ls, orgs] = await Promise.all([
    db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, meetingId)).orderBy(asc(meetingParticipants.name)),
    db.select().from(meetingActions).where(eq(meetingActions.meetingId, meetingId)),
    db.select().from(lots).where(eq(lots.projectId, m.projectId)).orderBy(asc(lots.sort)),
    db.select().from(organizations),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const minutes = (m.minutes ?? {}) as { general?: string; points?: { lotId: string; text: string }[] };
  const points = (minutes.points ?? []).map((x) => ({ lot: ls.find((l) => l.id === x.lotId)?.name ?? "Lot", text: x.text }));
  return { m, p, parts, actions, orgName, general: minutes.general ?? "", points };
}

export async function meetingWhatsapp(meetingId: string): Promise<string> {
  const { m, p } = await meetingData(meetingId);
  return [`*${m.title} — ${p.name}*`, `🗓 ${longDateTime(m.startsAt)}`, m.location ? `📍 ${m.location}` : null,
    m.agenda ? `\n*Ordre du jour*\n${m.agenda}` : null, "\nMerci de confirmer votre présence."].filter(Boolean).join("\n");
}

export async function minutesText(meetingId: string): Promise<string> {
  const d = await meetingData(meetingId);
  const out = [`${d.m.title} — ${d.p.name}`, longDateTime(d.m.startsAt), ""];
  out.push("PARTICIPANTS", ...d.parts.map((x) => `- ${x.name}${x.orgId ? ` (${d.orgName.get(x.orgId)})` : ""} : ${ATT[x.attendance]}`), "");
  if (d.general) out.push("POINTS GÉNÉRAUX", d.general, "");
  for (const pt of d.points) out.push(pt.lot.toUpperCase(), pt.text, "");
  if (d.actions.length) {
    out.push("ACTIONS");
    for (const a of d.actions) {
      const who = a.ownerOrgId ? d.orgName.get(a.ownerOrgId) : a.ownerName;
      out.push(`- ${a.text}${who ? ` — ${who}` : ""}${a.dueDate ? ` — pour le ${fmtDate(a.dueDate)}` : ""}${a.done ? " (fait)" : ""}`);
    }
  }
  return out.join("\n").trim();
}

// ---------------------------------------------------------------- PDF
export type Doc = InstanceType<typeof PDFDocument>;
export const M = 36; // marge

export function newDoc(layout: "portrait" | "landscape", title: string, subtitle: string) {
  const doc = new PDFDocument({ size: "A4", layout, margin: M, bufferPages: true, info: { Title: `${title} — ${subtitle}`, Author: "CHATTAL Ingénierie & Coordination" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  const W = doc.page.width;
  // En-tête : logo à gauche, titre à droite, filet rouge dessous.
  doc.image(LOGO_PNG, M - 6, 6, { height: 48 });
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(14).text(title, 220, 16, { width: W - 220 - M, align: "right" });
  doc.fillColor(GREY).font("Helvetica").fontSize(9.5).text(subtitle, 220, 35, { width: W - 220 - M, align: "right" });
  doc.rect(0, 58, W, 2.5).fill(RED);
  doc.fillColor(INK).y = 72;
  return { doc, done };
}

export function finish(doc: Doc, footer: string) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // sinon écrire dans la marge basse ouvre une page vide
    const y = doc.page.height - 24;
    doc.font("Helvetica").fontSize(7.5).fillColor(GREY);
    doc.text(footer, M, y, { lineBreak: false });
    doc.text(`${i + 1} / ${range.count}`, doc.page.width - M - 60, y, { width: 60, align: "right", lineBreak: false });
  }
  doc.end();
}

export const bottom = (doc: Doc) => doc.page.height - 40;

export function heading(doc: Doc, text: string) {
  if (doc.y > bottom(doc) - 60) doc.addPage();
  doc.moveDown(0.6).font("Helvetica-Bold").fontSize(11).fillColor(RED).text(text, M).fillColor(INK).moveDown(0.3);
}

/** Tableau à lignes de hauteur variable, avec en-tête répété à chaque page. */
export function table(doc: Doc, cols: { label: string; w: number; align?: "left" | "right" | "center"; bold?: boolean }[], rows: string[][]) {
  const total = doc.page.width - 2 * M, sum = cols.reduce((n, c) => n + c.w, 0);
  const widths = cols.map((c) => (c.w / sum) * total), pad = 4;
  const header = () => {
    const y = doc.y;
    doc.rect(M, y, total, 16).fill(INK);
    let x = M;
    cols.forEach((c, i) => { doc.fillColor("#fff").font("Helvetica-Bold").fontSize(7.5).text(c.label.toUpperCase(), x + pad, y + 5, { width: widths[i] - 2 * pad, align: c.align ?? "left", lineBreak: false }); x += widths[i]; });
    doc.y = y + 16; doc.fillColor(INK);
  };
  header();
  rows.forEach((row, r) => {
    doc.fontSize(8.5);
    const h = Math.max(...row.map((cell, i) => doc.font(cols[i].bold ? "Helvetica-Bold" : "Helvetica").heightOfString(cell || " ", { width: widths[i] - 2 * pad }))) + 2 * pad;
    if (doc.y + h > bottom(doc)) { doc.addPage(); doc.y = M; header(); }
    const y = doc.y;
    if (r % 2) doc.rect(M, y, total, h).fill(SOFT);
    let x = M;
    row.forEach((cell, i) => { doc.fillColor(INK).font(cols[i].bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).text(cell || "", x + pad, y + pad, { width: widths[i] - 2 * pad, align: cols[i].align ?? "left" }); x += widths[i]; });
    doc.moveTo(M, y + h).lineTo(M + total, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + h;
  });
  doc.x = M;
}

/** État d'avancement : synthèse par lot, détail des travaux par lot trié par avancement, réserves non levées. */
export async function progressPdf(projectId: string): Promise<Buffer> {
  const s = await siteSnapshot(projectId);
  const { doc, done } = newDoc("landscape", "État d'avancement", `${s.project.name} — au ${fmtDate(s.on)}`);
  const y0 = doc.y;
  doc.font("Helvetica-Bold").fontSize(22).fillColor(INK).text(pct(s.stats.verified), M, y0, { lineBreak: false });
  const x1 = M + doc.widthOfString(pct(s.stats.verified)) + 10;
  doc.font("Helvetica").fontSize(10).fillColor(GREY).text(
    `avancement global validé${s.project.targetOpeningDate ? `  ·  ouverture prévue le ${fmtDate(s.project.targetOpeningDate)}` : ""}${s.stats.late ? `  ·  ${s.stats.late} tâche(s) hors délai` : ""}`,
    x1, y0 + 9, { lineBreak: false });
  doc.fillColor(INK); doc.x = M; doc.y = y0 + 30;
  heading(doc, "Synthèse par lot");
  table(doc, [{ label: "Lot", w: 5, bold: true }, { label: "Entreprise", w: 4 }, { label: "Tâches", w: 1.2, align: "right" }, { label: "Avancement", w: 1.6, align: "right", bold: true }],
    s.lots.map((l) => { const st = s.stats.byLot.get(l.id)!; return [l.name, l.contractorOrgId ? s.orgName.get(l.contractorOrgId) ?? "" : "À attribuer", String(st.count), pct(st.verified)]; }));
  for (const l of s.lots) {
    const mine = s.tasks.filter((t) => t.lotId === l.id).sort((a, b) => b.verified - a.verified);
    if (!mine.length) continue;
    heading(doc, `${l.name}${l.contractorOrgId ? ` — ${s.orgName.get(l.contractorOrgId)}` : ""}`);
    table(doc, [{ label: "Travaux", w: 4.2, bold: true }, { label: "%", w: 0.9, align: "right", bold: true }, { label: "Début", w: 1.1 }, { label: "Fin", w: 1.1 },
      { label: "Dernier état", w: 4 }, { label: "Reste à faire", w: 5 }, { label: "Responsable", w: 2.2 }, { label: "Priorité", w: 1.3 }],
      mine.map((t) => [`${t.title}${t.isExtra ? " (TS)" : ""}`, pct(t.verified), fmtDate(t.startDate, true), fmtDate(t.endDate, true),
        t.statusNote ?? "", t.remarks ?? "", t.responsible ?? "", PRIORITY[t.priority]]));
  }
  if (s.openReserves.length) {
    heading(doc, `Réserves non levées (${s.openReserves.length})`);
    table(doc, [{ label: "Réserve", w: 5, bold: true }, { label: "Lot", w: 3 }, { label: "Zone", w: 2 }, { label: "Gravité", w: 1.3 }, { label: "État", w: 1.6 }, { label: "Échéance", w: 1.4 }],
      s.openReserves.map((r) => [r.title, s.lots.find((l) => l.id === r.lotId)?.name ?? "", r.zone ?? "", r.severity, RES[r.status], fmtDate(r.dueDate)]));
  }
  finish(doc, `CHATTAL Ingénierie & Coordination — ${s.project.name} — État d'avancement au ${fmtDate(s.on)}`);
  return done;
}

/** Rapport photos : toutes les photos du site sur une période, quatre par page, légendées. */
export async function photosPdf(projectId: string, from: string, to: string): Promise<{ pdf: Buffer; count: number }> {
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const rows = await db.select({ d: documents, v: documentVersions }).from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId))
    .where(and(eq(documents.projectId, projectId), eq(documents.category, "photo"), inArray(documentVersions.mimeType, ["image/jpeg", "image/png"]),
      gte(documentVersions.createdAt, new Date(`${from}T00:00:00Z`)), lte(documentVersions.createdAt, new Date(`${to}T23:59:59Z`))))
    .orderBy(asc(documentVersions.createdAt));
  const SOURCE: Record<string, string> = { journal: "Visite", reserve: "Réserve", reunion: "Réunion" };
  const period = from === to ? `du ${fmtDate(from)}` : `du ${fmtDate(from)} au ${fmtDate(to)}`;
  const { doc, done } = newDoc("landscape", "Rapport photos", `${p.name} — ${period}`);
  const W = doc.page.width - 2 * M, gap = 12, cw = (W - gap) / 2, top = 66, ch = (doc.page.height - top - 44 - gap) / 2;
  if (!rows.length) doc.font("Helvetica").fontSize(11).fillColor(GREY).text("Aucune photo sur cette période.", M, 90);
  rows.forEach(({ d, v }, i) => {
    if (i && i % 4 === 0) doc.addPage();
    const firstPage = i < 4, y0 = firstPage ? top : M;
    const h = firstPage ? ch : (doc.page.height - M - 44 - gap) / 2;
    const x = M + (i % 2) * (cw + gap), y = y0 + (Math.floor((i % 4) / 2)) * (h + gap);
    try { doc.image(readFileSync(resolveStored(v.storagePath)), x, y, { fit: [cw, h - 14], align: "center", valign: "center" }); }
    catch { doc.rect(x, y, cw, h - 14).strokeColor(LINE).stroke(); }
    doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text(`${SOURCE[d.entityType ?? ""] ?? "Photo"} · ${fmtDate(localDate(v.createdAt))}`, x, y + h - 10, { width: cw, lineBreak: false });
  });
  finish(doc, `CHATTAL Ingénierie & Coordination — ${p.name} — Rapport photos ${period}`);
  return { pdf: await done, count: rows.length };
}

export async function minutesPdf(meetingId: string): Promise<Buffer> {
  const d = await meetingData(meetingId);
  const { doc, done } = newDoc("portrait", "Compte rendu de réunion", d.p.name);
  doc.font("Helvetica-Bold").fontSize(14).text(d.m.title, M);
  doc.font("Helvetica").fontSize(10).fillColor(GREY).text(`${longDateTime(d.m.startsAt)}${d.m.location ? `  ·  ${d.m.location}` : ""}`).fillColor(INK);
  heading(doc, "Participants");
  table(doc, [{ label: "Nom", w: 4, bold: true }, { label: "Société", w: 4 }, { label: "Présence", w: 2 }],
    d.parts.map((x) => [x.name, x.orgId ? d.orgName.get(x.orgId) ?? "" : "", ATT[x.attendance]]));
  const para = (title: string, text: string) => { heading(doc, title); doc.font("Helvetica").fontSize(9.5).text(text, M, doc.y, { width: doc.page.width - 2 * M, lineGap: 2 }); };
  if (d.m.agenda) para("Ordre du jour", d.m.agenda);
  if (d.general) para("Points généraux", d.general);
  for (const pt of d.points) para(pt.lot, pt.text);
  if (d.actions.length) {
    heading(doc, "Actions");
    table(doc, [{ label: "Action", w: 6, bold: true }, { label: "Responsable", w: 3 }, { label: "Échéance", w: 1.6 }, { label: "État", w: 1.2 }],
      d.actions.map((a) => [a.text, (a.ownerOrgId ? d.orgName.get(a.ownerOrgId) : a.ownerName) ?? "", fmtDate(a.dueDate), a.done ? "Fait" : "À faire"]));
  }
  finish(doc, `CHATTAL Ingénierie & Coordination — ${d.p.name} — ${d.m.title} du ${fmtDate(localDate(d.m.startsAt))}`);
  return done;
}
