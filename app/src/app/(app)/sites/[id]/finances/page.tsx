import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import {
  deleteAmendment, deleteExpense, deletePo, deleteStatement, importLines, moveStatement, saveAmendment, saveExpense, saveLines, savePo, saveRetention, saveSiteProrata, saveStatement, setProrataPaid,
} from "@/app/actions-finance";
import { db } from "@/db";
import { AMENDMENT_STATUS, PO_STATUS, amendments, lots, organizations, poLines, prorataExpenses, purchaseOrders, statementLines, statements, tasks, users, type StatementStatus } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { atLeast, dh, lineAmount, nextStatus, poSummary, prevStatus, prorataTable, quantityDetail, round2, ttc } from "@/lib/finance";
import { canSeeFinances } from "@/lib/policy";
import { lotStats, today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { fmtDate, pct } from "@/components/ui";
import { ConfirmButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { Photos, attachmentsFor } from "@/components/photos";

const ST_TONE: Record<StatementStatus, string> = {
  recu: "bg-sunk text-muted", verifie: "bg-info-soft text-info", valide: "bg-warn-soft text-warn", facture: "bg-brand-soft text-brand", paye: "bg-ok-soft text-ok",
};
const WAIT_DAYS = 15;

/** Finances d'un site : bons de commande, avenants, décomptes et compte prorata. Pilotage uniquement. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; importe?: string; ignore?: string }> }) {
  const { id } = await params;
  const { erreur, importe, ignore } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  // Même réponse que pour une page inexistante : rien n'indique qu'une rubrique Finances existe.
  if (!loaded || !canSeeFinances(user, loaded.ctx)) notFound();
  const [t, tc] = await Promise.all([getTranslations("fin"), getTranslations("common")]);
  const [pos, ams, sts, exps, orgs, ls, tk, people, poFiles, stFiles, bord, qtys] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.projectId, id)).orderBy(asc(purchaseOrders.createdAt)),
    db.select().from(amendments).where(eq(amendments.projectId, id)).orderBy(asc(amendments.createdAt)),
    db.select().from(statements).where(eq(statements.projectId, id)),
    db.select().from(prorataExpenses).where(eq(prorataExpenses.projectId, id)).orderBy(asc(prorataExpenses.expenseDate)),
    db.select().from(organizations).orderBy(asc(organizations.name)),
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)),
    db.select({ id: users.id, name: users.fullName }).from(users),
    attachmentsFor(id, "bc"), attachmentsFor(id, "decompte"),
    db.select().from(poLines).where(eq(poLines.projectId, id)).orderBy(asc(poLines.sort)),
    db.select({ q: statementLines }).from(statementLines).innerJoin(statements, eq(statements.id, statementLines.statementId)).where(eq(statements.projectId, id)),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name])), lotName = new Map(ls.map((l) => [l.id, l.name])), who = new Map(people.map((p) => [p.id, p.name]));
  const companies = orgs.filter((o) => o.type !== "chattal" && o.type !== "client");
  const on = today();
  /** Quantités cumulées d'un décompte, par ligne du bordereau. */
  const qtyOf = (statementId?: string) => new Map(qtys.filter((x) => x.q.statementId === statementId).map((x) => [x.q.poLineId, x.q.cumulativeQty]));
  const nq = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

  const rows = pos.map((po) => {
    const s = poSummary(po, ams, sts);
    // Avancement physique validé des travaux de cet intervenant : le lot du bon de commande, sinon tous ses lots.
    const mine = po.lotId ? ls.filter((l) => l.id === po.lotId) : ls.filter((l) => l.contractorOrgId === po.orgId);
    const work = tk.filter((x) => mine.some((l) => l.id === x.lotId));
    const physical = work.length ? lotStats(work, on).verified : null;
    return { po, s, physical, ahead: physical != null && s.billedPct - physical > 10 };
  });
  const sum = (pick: (r: (typeof rows)[number]) => number) => round2(rows.reduce((n, r) => n + pick(r), 0));
  const total = { contract: sum((r) => r.s.contract.current), billed: sum((r) => r.s.billed), paid: sum((r) => r.s.paid), toPay: sum((r) => r.s.toPay), pending: sum((r) => r.s.pending), remaining: sum((r) => r.s.remaining) };
  const expenses = round2(exps.reduce((n, e) => n + e.amountHt, 0));
  const trcTotal = loaded.project.trcTotal, holder = loaded.project.prorataHolderOrgId;
  const table = prorataTable(rows.map((r) => ({ id: r.po.id, ttc: r.s.contractTtc, prorataDue: r.s.prorataDue, trcDeducted: r.s.trc })), trcTotal);
  const prorataDue = sum((r) => r.s.prorataDue), prorataCollected = sum((r) => (r.s.prorataPaid ? r.s.prorataDue : 0));

  // Points d'attention.
  const withPo = new Set(pos.map((p) => p.orgId));
  const noPo = [...new Set(ls.map((l) => l.contractorOrgId).filter((x): x is string => !!x && !withPo.has(x)))];
  const waiting = rows.flatMap((r) => r.s.lines.filter((l) => l.status !== "paye").map((l) => {
    const st = sts.find((x) => x.id === l.id)!;
    const since = st.invoicedOn ?? st.validatedOn ?? st.verifiedOn ?? st.statementDate;
    return { r, l, days: daysBetween(since, on) };
  })).filter((x) => x.days > WAIT_DAYS);
  const alerts: { href: string; text: string; tone: string }[] = [
    ...rows.filter((r) => r.ahead).map((r) => ({ href: `#${r.po.id}`, tone: "bg-crit", text: t("alertAhead", { org: orgName.get(r.po.orgId) ?? "", fin: Math.round(r.s.billedPct), phys: Math.round(r.physical ?? 0) }) })),
    ...waiting.map((x) => ({ href: `#${x.r.po.id}`, tone: "bg-warn", text: t("alertWaiting", { org: orgName.get(x.r.po.orgId) ?? "", n: x.l.number, status: t(`st_${x.l.status}`), days: x.days }) })),
    ...rows.filter((r) => r.po.status === "devis" || r.po.status === "devis_valide").map((r) => ({ href: `#${r.po.id}`, tone: "bg-warn", text: t("alertQuote", { org: orgName.get(r.po.orgId) ?? "", status: t(`po_${r.po.status}`) }) })),
    ...noPo.map((o) => ({ href: "#nouveau", tone: "bg-info", text: t("alertNoPo", { org: orgName.get(o) ?? "" }) })),
  ];

  const Money = ({ v, strong }: { v: number; strong?: boolean }) => <span className={`num whitespace-nowrap ${strong ? "font-bold" : ""}`}>{dh(v)}</span>;
  const Line = ({ label, v, tone = "", strong }: { label: string; v: number; tone?: string; strong?: boolean }) => (
    <div className={`flex justify-between gap-3 py-0.5 ${strong ? "border-t border-line pt-1.5 font-bold" : ""}`}><dt className={strong ? "" : "text-muted"}>{label}</dt><dd className={`num ${tone}`}>{dh(v)}</dd></div>
  );
  const Bar = ({ label, value, tone }: { label: string; value: number | null; tone: string }) => (
    <div className="flex items-center gap-2 text-[12.5px]">
      <span className="w-20 flex-none text-muted">{label}</span>
      <span className="relative h-1.5 flex-1 rounded-full bg-bar"><i className={`absolute inset-y-0 start-0 rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} /></span>
      <b className="num w-11 flex-none text-end">{value == null ? "—" : pct(value)}</b>
    </div>
  );
  const PoFields = ({ po }: { po?: (typeof pos)[number] }) => (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">{t("company")}</label>
          <select className="field" name="orgId" defaultValue={po?.orgId ?? ""} required>
            <option value="" disabled>{t("choose")}</option>
            {companies.map((o) => <option key={o.id} value={o.id}>{o.name}{o.trade ? ` — ${o.trade}` : ""}</option>)}
          </select></div>
        <div><label className="label">{t("lot")}</label>
          <select className="field" name="lotId" defaultValue={po?.lotId ?? ""}><option value="">{t("allLots")}</option>{ls.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div><label className="label">{t("poNumber")}</label><input className="field" name="number" defaultValue={po?.number ?? ""} /></div>
        <div><label className="label">{t("date")}</label><input className="field" type="date" name="orderDate" defaultValue={po?.orderDate ?? ""} /></div>
      </div>
      <div><label className="label">{t("object")}</label><input className="field" name="object" defaultValue={po?.object ?? ""} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2"><label className="label">{t("amountHt")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name="amountHt" defaultValue={po?.amountHt ?? ""} required readOnly={!!po && bord.some((l) => l.poId === po.id)} /></div>
        <div><label className="label">{t("vat")}</label><input className="field num" type="number" step="0.01" min="0" max="100" name="vatRate" defaultValue={po?.vatRate ?? 20} required /></div>
        <div><label className="label">{t("status")}</label><select className="field" name="status" defaultValue={po?.status ?? "emis"}>{PO_STATUS.map((x) => <option key={x} value={x}>{t(`po_${x}`)}</option>)}</select></div>
        <div className="col-span-2 sm:col-span-2"><label className="label">{t("retentionPct")}</label><input className="field num" type="number" step="0.01" min="0" max="100" name="retentionPct" defaultValue={po?.retentionPct ?? 10} required /></div>
        <div className="col-span-2 sm:col-span-2"><label className="label">{t("proratePct")}</label><input className="field num" type="number" step="0.01" min="0" max="100" name="proratePct" defaultValue={po?.proratePct ?? 2} required /></div>
      </div>
      <p className="text-[13px] text-muted">{t("ratesHint")}</p>
      <div><label className="label">{t("files")}</label><input className="field" type="file" name="files" multiple /></div>
    </>
  );
  const StatementFields = ({ poId, st }: { poId: string; st?: (typeof sts)[number] }) => {
    const lines = bord.filter((l) => l.poId === poId);
    const all = sts.filter((x) => x.poId === poId).sort((a, b) => a.number - b.number);
    const last = all.at(-1);
    // Quantités de départ : celles du décompte modifié, sinon celles du dernier décompte (on ne saisit que ce qui a bougé).
    const prevSt = st ? all.filter((x) => x.number < st.number).at(-1) : last;
    const prevQ = qtyOf(prevSt?.id), ownQ = qtyOf(st?.id);
    const byQty = lines.length > 0 && (!st || ownQ.size > 0);
    // Avance et prorata ne se déduisent pas sur ces marchés : les champs n'apparaissent que s'ils portent déjà un montant.
    const deductions = (["retentionHt", "trcHt", "prorataHt", "advanceHt", "penaltiesHt"] as const).filter((k) => (k !== "advanceHt" && k !== "prorataHt") || (st?.[k] ?? 0) > 0);
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <div className={byQty ? "col-span-2" : ""}><label className="label">{t("date")}</label><input className="field" type="date" name="statementDate" defaultValue={st?.statementDate ?? on} required /></div>
          {!byQty && <div><label className="label">{t("cumulative")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name="cumulativeHt" defaultValue={st?.cumulativeHt ?? ""} required /></div>}
        </div>
        {byQty && (
          <div>
            <label className="label">{t("qtyCumulative")}</label>
            <div className="divide-y divide-line rounded-xl border border-line bg-card">
              {lines.map((l) => (
                <label key={l.id} className="flex items-center gap-2 px-2.5 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[13px] leading-snug">{l.ref && <b className="me-1">{l.ref}</b>}{l.label}</span>
                    <span className="num block text-xs text-muted">{t("qtyMarket", { qty: nq(l.qty), unit: l.unit ?? "" })} · {t("qtyPrev", { qty: nq(prevQ.get(l.id) ?? 0) })}</span>
                  </span>
                  <input className="field num w-24 flex-none text-end" type="text" inputMode="decimal" pattern="[0-9 ]*[.,]?[0-9]*" name={`q_${l.id}`} defaultValue={nq(ownQ.get(l.id) ?? prevQ.get(l.id) ?? 0)} aria-label={l.label} />
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-muted">{t("qtyHint")}</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {byQty && <div className="col-span-2"><label className="label">{t("offLines")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name="offLinesHt" defaultValue={st?.offLinesHt || ""} placeholder="0" /></div>}
          {deductions.map((k) => (
            <div key={k}><label className="label">{t(k)}</label>
              <input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name={k} defaultValue={st ? st[k] : ""} placeholder={!st && (k === "retentionHt" || k === "trcHt") ? t("auto") : "0"} /></div>
          ))}
        </div>
        {!byQty && <p className="text-[13px] text-muted">{t("cumulativeHint")}</p>}
        {(!st || st.id === last?.id) && (
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="isFinal" defaultChecked={st?.isFinal} className="mt-1" /><span><b>{t("isFinal")}</b><span className="block text-[13px] text-muted">{t("isFinalHint")}</span></span></label>
        )}
        <textarea className="field text-sm" rows={2} name="note" defaultValue={st?.note ?? ""} placeholder={t("note")} />
        <div><label className="label">{t("files")}</label><input className="field" type="file" name="files" multiple /></div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      {(erreur === "cumul" || erreur === "solde" || erreur === "final") && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t(erreur === "cumul" ? "errCumul" : erreur === "solde" ? "errSettled" : "errFinal")}</p>}
      {importe != null && <p role="status" className="rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{t("imported", { n: Number(importe) || 0, skipped: Number(ignore) || 0 })}</p>}
      <p className="flex items-center gap-2 text-[13px] text-muted"><span className="size-2 rounded-full bg-brand" />{t("private")}</p>

      {/* Synthèse du site */}
      <section className="card p-4">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {([[t("kContract"), total.contract, ""], [t("kBilled"), total.billed, ""], [t("kPaid"), total.paid, "text-ok"], [t("kToPay"), total.toPay, total.toPay ? "text-brand" : ""]] as [string, number, string][]).map(([l, v, tone]) => (
            <div key={l}><div className="text-xs text-muted">{l}</div><div className={`num text-lg leading-tight font-bold sm:text-xl ${tone}`}>{dh(v, false)}</div></div>
          ))}
        </div>
        <div className="relative mt-3 h-2 rounded-full bg-bar">
          <i className="absolute inset-y-0 start-0 rounded-full bg-brand/40" style={{ width: `${total.contract ? Math.min(100, (total.billed / total.contract) * 100) : 0}%` }} />
          <i className="absolute inset-y-0 start-0 rounded-full bg-ok" style={{ width: `${total.contract ? Math.min(100, (total.paid / total.contract) * 100) : 0}%` }} />
        </div>
        <div className="num mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted">
          <span>{t("kBilledPct", { pct: total.contract ? Math.round((total.billed / total.contract) * 100) : 0 })}</span>
          <span>{t("kRemaining")} : {dh(total.remaining, false)}</span>
          {total.pending > 0 && <span>{t("kPending")} : {dh(total.pending, false)}</span>}
          <span>{t("htDh")}</span>
        </div>
        {pos.length > 0 && <a href={`/sites/${id}/finances/situation.csv`} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand"><Icon name="download" className="size-4" />{t("exportSite")}</a>}
      </section>

      {alerts.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("alerts")}</h2>
          {alerts.map((a, i) => (
            <a key={i} href={a.href} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 hover:bg-sunk/50">
              <span className={`size-2 flex-none rounded-full ${a.tone}`} /><span className="min-w-0 flex-1">{a.text}</span><Icon name="chevron" className="size-4 text-muted" />
            </a>
          ))}
        </section>
      )}

      {pos.length === 0 && <div className="rounded-2xl border border-dashed border-line px-5 py-7 text-center text-muted"><b className="mb-1 block text-base text-ink">{t("emptyTitle")}</b>{t("emptyText")}</div>}

      {/* Un bloc par bon de commande */}
      {rows.map(({ po, s, physical, ahead }) => {
        const poAms = ams.filter((a) => a.poId === po.id);
        const lines = bord.filter((l) => l.poId === po.id);
        const lastQ = qtyOf(s.lines.at(-1)?.id);
        const retained = round2(s.retentionHeld + s.retentionReleased);
        return (
          <section key={po.id} id={po.id} className="card scroll-mt-20 overflow-hidden">
            <details className="group/po">
              <summary className="cursor-pointer p-4 active:bg-sunk">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[15px]">{orgName.get(po.orgId)}</b>
                    <span className="block truncate text-[13px] text-muted">{[po.number ? `${t("po")} ${po.number}` : null, po.lotId ? lotName.get(po.lotId) : po.object, t(`po_${po.status}`)].filter(Boolean).join(" · ")}</span>
                    {s.final && <span className="pill mt-1 bg-ok-soft text-ok">{t("settled")}</span>}
                  </div>
                  <div className="text-end"><Money v={s.contract.current} strong /><span className="block text-xs text-muted">{t("contractHt")}</span></div>
                  <Icon name="chevron" className="mt-1 size-4 text-muted transition group-open/po:rotate-90" />
                </div>
                <div className="mt-3 space-y-1.5">
                  <Bar label={t("financial")} value={s.billedPct} tone={ahead ? "bg-crit" : "bg-brand"} />
                  <Bar label={t("physical")} value={physical} tone="bg-ink/50" />
                </div>
                <div className="num mt-2.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted">
                  <span>{t("billed")} <b className="text-ink">{dh(s.billed, false)}</b></span>
                  <span>{t("paid")} <b className="text-ok">{dh(s.paid, false)}</b></span>
                  {s.toPay > 0 && <span>{t("toPay")} <b className="text-brand">{dh(s.toPay, false)}</b></span>}
                </div>
              </summary>

              <div className="space-y-4 border-t border-line p-4">
                <dl className="text-sm">
                  <Line label={t("poInitial")} v={s.contract.initial} />
                  {s.contract.approved !== 0 && <Line label={t("amApproved")} v={s.contract.approved} />}
                  <Line label={t("contractHt")} v={s.contract.current} strong />
                  <Line label={t("contractTtc", { vat: po.vatRate })} v={ttc(s.contract.current, po.vatRate)} />
                  {s.contract.proposed !== 0 && <Line label={t("amProposed")} v={s.contract.proposed} tone="text-warn" />}
                  <Line label={t("billed")} v={s.billed} />
                  <Line label={s.final ? t("gap") : t("remaining")} v={s.remaining} />
                  {s.retention > 0 && <Line label={t("retentionHt")} v={s.retention} />}
                  {s.retentionReleased > 0 && <Line label={t("retReleased")} v={-s.retentionReleased} tone="text-ok" />}
                  {s.trc > 0 && <Line label={t("trcHt")} v={s.trc} />}
                  {s.prorata > 0 && <Line label={t("prorataHt")} v={s.prorata} />}
                  {s.advance > 0 && <Line label={t("advanceHt")} v={s.advance} />}
                  {s.penalties > 0 && <Line label={t("penaltiesHt")} v={s.penalties} tone="text-crit" />}
                </dl>
                {po.object && <p className="text-sm">{po.object}</p>}
                {po.notes && <p className="text-sm whitespace-pre-line text-muted">{po.notes}</p>}
                <Photos items={poFiles.get(po.id)} />

                {/* Bordereau de prix */}
                <details className="group/bd rounded-xl border border-line">
                  <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 active:bg-sunk">
                    <span className="min-w-0 flex-1"><b className="block text-sm">{t("bordereau")}</b><span className="block text-[12.5px] text-muted">{lines.length ? t("bordereauCount", { n: lines.length }) : t("bordereauEmpty")}</span></span>
                    <Icon name="chevron" className="size-4 text-muted transition group-open/bd:rotate-90" />
                  </summary>
                  <div className="space-y-3 border-t border-line p-3">
                    {lines.length > 0 && (
                      <form action={saveLines} className="space-y-2">
                        <input type="hidden" name="poId" value={po.id} />
                        <div className="divide-y divide-line">
                          {lines.map((l) => {
                            const done = lastQ.get(l.id) ?? 0;
                            return (
                              <details key={l.id} className="group/ln py-2">
                                <summary className="flex cursor-pointer items-start gap-2">
                                  <span className="min-w-0 flex-1">
                                    <span className="line-clamp-2 text-[13px] leading-snug">{l.ref && <b className="me-1">{l.ref}</b>}{l.label}</span>
                                    <span className="num block text-xs text-muted">{nq(l.qty)} {l.unit} × {dh(l.unitPrice)}{lastQ.size > 0 && <> · <span className={done > l.qty ? "font-semibold text-crit" : ""}>{t("qtyDone", { qty: nq(done) })}</span></>}</span>
                                  </span>
                                  <span className="num text-sm font-semibold whitespace-nowrap">{dh(lineAmount(l.qty, l.unitPrice))}</span>
                                </summary>
                                <div className="mt-2 grid grid-cols-6 gap-2">
                                  <input className="field col-span-2" name={`ref_${l.id}`} defaultValue={l.ref ?? ""} placeholder={t("lnRef")} aria-label={t("lnRef")} />
                                  <input className="field col-span-4" name={`label_${l.id}`} defaultValue={l.label} required aria-label={t("lnLabel")} />
                                  <input className="field col-span-2" name={`unit_${l.id}`} defaultValue={l.unit ?? ""} placeholder={t("lnUnit")} aria-label={t("lnUnit")} />
                                  <input className="field num col-span-2" inputMode="decimal" name={`qty_${l.id}`} defaultValue={nq(l.qty)} aria-label={t("lnQty")} />
                                  <input className="field num col-span-2" inputMode="decimal" name={`pu_${l.id}`} defaultValue={nq(l.unitPrice)} aria-label={t("lnPrice")} />
                                  <label className="col-span-6 flex items-center gap-2 text-[13px] text-crit"><input type="checkbox" name={`del_${l.id}`} /> {t("lnDelete")}</label>
                                </div>
                              </details>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-6 gap-2 rounded-lg bg-sunk/60 p-2">
                          <span className="col-span-6 text-xs font-semibold text-muted">{t("lnAdd")}</span>
                          <input className="field col-span-2" name="ref_new" placeholder={t("lnRef")} aria-label={t("lnRef")} />
                          <input className="field col-span-4" name="label_new" placeholder={t("lnLabel")} aria-label={t("lnLabel")} />
                          <input className="field col-span-2" name="unit_new" placeholder={t("lnUnit")} aria-label={t("lnUnit")} />
                          <input className="field num col-span-2" inputMode="decimal" name="qty_new" placeholder={t("lnQty")} aria-label={t("lnQty")} />
                          <input className="field num col-span-2" inputMode="decimal" name="pu_new" placeholder={t("lnPrice")} aria-label={t("lnPrice")} />
                        </div>
                        <button className="btn btn-sm btn-primary w-full">{t("lnSave")}</button>
                      </form>
                    )}
                    <details open={lines.length === 0}>
                      <summary className="cursor-pointer py-1 text-sm font-semibold text-brand">+ {t("importTitle")}</summary>
                      <form action={importLines} className="mt-2 space-y-2">
                        <input type="hidden" name="poId" value={po.id} />
                        <textarea className="field num text-[13px]" rows={5} name="text" required placeholder={t("importPlaceholder")} />
                        <p className="text-[13px] text-muted">{t("importHint")}</p>
                        <button className="btn w-full">{t("importGo")}</button>
                      </form>
                    </details>
                  </div>
                </details>

                {/* Décomptes */}
                <div>
                  <h3 className="eyebrow mb-1.5">{t("statements")}</h3>
                  {s.lines.length === 0 && <p className="text-sm text-muted">{t("noStatements")}</p>}
                  <div className="divide-y divide-line rounded-xl border border-line empty:hidden">
                    {s.lines.map((l) => {
                      const st = sts.find((x) => x.id === l.id)!;
                      const next = nextStatus(l.status), prev = prevStatus(l.status);
                      const steps: [StatementStatus, string | null][] = [["recu", st.statementDate], ["verifie", st.verifiedOn], ["valide", st.validatedOn], ["facture", st.invoicedOn], ["paye", st.paidOn]];
                      return (
                        <details key={l.id} className="group/st">
                          <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 active:bg-sunk group-open/st:bg-sunk/60">
                            <span className="min-w-0 flex-1">
                              <b className="block text-sm">{st.isFinal ? t("finalN", { n: l.number }) : t("statementN", { n: l.number })}</b>
                              <span className="num block text-[12.5px] text-muted">{fmtDate(st.statementDate)}</span>
                            </span>
                            <span className="text-end"><Money v={l.net} strong /><span className="block text-xs text-muted">{t("net")}</span></span>
                            <span className={`pill ${ST_TONE[l.status]}`}>{t(`st_${l.status}`)}</span>
                          </summary>
                          <div className="space-y-3 bg-sunk/60 px-3 pt-1 pb-3">
                            <dl className="text-sm">
                              <Line label={t("cumulative")} v={l.cumulativeHt} />
                              <Line label={t("previous")} v={-l.previous} />
                              <Line label={t("period")} v={l.period} strong />
                              {l.retentionHt > 0 && <Line label={t("retentionHt")} v={-l.retentionHt} />}
                              {(l.trcHt ?? 0) > 0 && <Line label={t("trcHt")} v={-(l.trcHt ?? 0)} />}
                              {l.prorataHt > 0 && <Line label={t("prorataHt")} v={-l.prorataHt} />}
                              {l.advanceHt > 0 && <Line label={t("advanceHt")} v={-l.advanceHt} />}
                              {l.penaltiesHt > 0 && <Line label={t("penaltiesHt")} v={-l.penaltiesHt} tone="text-crit" />}
                              <Line label={t("netHt")} v={l.net} strong />
                              <Line label={t("netTtc", { vat: po.vatRate })} v={ttc(l.net, po.vatRate)} />
                            </dl>
                            {/* Parcours du décompte, étape par étape */}
                            <ol className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
                              {steps.map(([k, d]) => (
                                <li key={k} className={`flex items-center gap-1.5 ${atLeast(l.status, k) ? "font-semibold" : "text-muted"}`}>
                                  <span className={`size-2 rounded-full ${atLeast(l.status, k) ? "bg-ok" : "bg-line"}`} />{t(`st_${k}`)}{d && atLeast(l.status, k) && <span className="num font-normal text-muted">{fmtDate(d, true)}</span>}
                                </li>
                              ))}
                            </ol>
                            {(() => {
                              const own = qtyOf(l.id);
                              if (!own.size) return null;
                              const prevLine = s.lines[s.lines.indexOf(l) - 1];
                              const moved = quantityDetail(lines, own, qtyOf(prevLine?.id)).filter((x) => x.cumQty > 0 || x.prevQty > 0);
                              return (
                                <details>
                                  <summary className="cursor-pointer py-1 text-[13px] font-semibold text-muted">{t("qtyDetail", { n: moved.length })}</summary>
                                  <ul className="mt-1 divide-y divide-line rounded-lg border border-line bg-card text-[13px]">
                                    {moved.map((x) => (
                                      <li key={x.id} className="flex items-start gap-2 px-2.5 py-1.5">
                                        <span className="min-w-0 flex-1"><span className="line-clamp-2 leading-snug">{x.label}</span>
                                          <span className={`num block text-xs ${x.over ? "font-semibold text-crit" : "text-muted"}`}>{nq(x.cumQty)} / {nq(x.qty)} {x.unit}{x.periodQty !== 0 && ` (${x.periodQty > 0 ? "+" : ""}${nq(x.periodQty)})`}{x.over && ` · ${t("qtyOver")}`}</span></span>
                                        <span className="num whitespace-nowrap">{dh(x.cumAmount)}</span>
                                      </li>
                                    ))}
                                    {st.offLinesHt > 0 && <li className="flex gap-2 px-2.5 py-1.5"><span className="flex-1">{t("offLines")}</span><span className="num">{dh(st.offLinesHt)}</span></li>}
                                  </ul>
                                </details>
                              );
                            })()}
                            <div className="flex flex-wrap gap-2">
                              <a className="btn btn-sm" target="_blank" href={`/sites/${id}/finances/decomptes/${l.id}/pdf`}><Icon name="download" className="size-4" />PDF</a>
                              <a className="btn btn-sm" href={`/sites/${id}/finances/decomptes/${l.id}/csv`}><Icon name="download" className="size-4" />Excel</a>
                            </div>
                            {st.statusBy && <p className="text-[12.5px] text-muted">{t("statusBy", { name: who.get(st.statusBy) ?? "" })}</p>}
                            {st.note && <p className="text-sm whitespace-pre-line">{st.note}</p>}
                            <Photos items={stFiles.get(l.id)} />
                            <form action={moveStatement} className="flex flex-wrap gap-2">
                              <input type="hidden" name="statementId" value={l.id} />
                              {next && <button name="direction" value="next" className="btn btn-primary flex-1">{t(`go_${next}`)}</button>}
                              {prev && <button name="direction" value="prev" className="btn btn-sm">{t("back", { status: t(`st_${prev}`) })}</button>}
                            </form>
                            <details>
                              <summary className="cursor-pointer py-1 text-[13px] font-semibold text-muted">{t("editStatement")}</summary>
                              <form action={saveStatement} className="mt-2 space-y-3">
                                <input type="hidden" name="poId" value={po.id} /><input type="hidden" name="statementId" value={l.id} />
                                <StatementFields poId={po.id} st={st} />
                                <div className="flex justify-between gap-2">
                                  <ConfirmButton formAction={deleteStatement} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                                  <button className="btn btn-sm btn-primary">{tc("save")}</button>
                                </div>
                              </form>
                            </details>
                          </div>
                        </details>
                      );
                    })}
                  </div>
                  {!s.final && (
                    <details className="mt-2">
                      <summary className="cursor-pointer py-1 text-sm font-semibold text-brand">+ {t("newStatement")}</summary>
                      <form action={saveStatement} className="mt-2 space-y-3"><input type="hidden" name="poId" value={po.id} /><StatementFields poId={po.id} /><button className="btn btn-primary w-full">{t("addStatement")}</button></form>
                    </details>
                  )}
                  {/* Marché soldé : libération de la retenue de garantie */}
                  {s.final && (
                    <div className="mt-3 rounded-xl border border-line bg-sunk/60 p-3">
                      <h4 className="text-sm font-bold">{t("retTitle")}</h4>
                      <p className="text-[13px] text-muted">{t("settledHint")}</p>
                      <dl className="mt-2 text-sm">
                        <Line label={t("retHeldTotal")} v={retained} />
                        <Line label={t("retReleased")} v={s.retentionReleased} tone={s.retentionReleased ? "text-ok" : ""} />
                        <Line label={t("retStill")} v={s.retentionHeld} strong />
                      </dl>
                      {s.retentionReleased > 0 && <p className="num mt-1 text-[12.5px] text-muted">{t("retReleasedOn", { date: fmtDate(po.retentionReleasedOn) })} · {po.retentionPaidOn ? t("retPaidOn", { date: fmtDate(po.retentionPaidOn) }) : t("retToPay")}</p>}
                      {retained > 0 && (
                        <details className="mt-2" open={s.retentionReleased === 0}>
                          <summary className="cursor-pointer py-1 text-sm font-semibold text-brand">{s.retentionReleased ? t("retEdit") : t("retRelease")}</summary>
                          <form action={saveRetention} className="mt-2 grid grid-cols-2 gap-3">
                            <input type="hidden" name="poId" value={po.id} />
                            <div className="col-span-2"><label className="label">{t("retAmount")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" min="0" max={retained} name="releasedHt" defaultValue={s.retentionReleased || retained} required /></div>
                            <div><label className="label">{t("retDate")}</label><input className="field" type="date" name="releasedOn" defaultValue={po.retentionReleasedOn ?? on} /></div>
                            <div><label className="label">{t("retPaidDate")}</label><input className="field" type="date" name="paidOn" defaultValue={po.retentionPaidOn ?? ""} /></div>
                            <p className="col-span-2 text-[13px] text-muted">{t("retHint")}</p>
                            <button className="btn btn-primary col-span-2">{tc("save")}</button>
                          </form>
                        </details>
                      )}
                    </div>
                  )}
                </div>

                {/* Avenants */}
                <div>
                  <h3 className="eyebrow mb-1.5">{t("amendments")}</h3>
                  {poAms.length === 0 && <p className="text-sm text-muted">{t("noAmendments")}</p>}
                  <div className="divide-y divide-line rounded-xl border border-line empty:hidden">
                    {poAms.map((a) => (
                      <details key={a.id} className="group/am">
                        <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 active:bg-sunk group-open/am:bg-sunk/60">
                          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{a.object}</b><span className="num block text-[12.5px] text-muted">{[a.number, fmtDate(a.amendmentDate)].filter((x) => x && x !== "—").join(" · ")}</span></span>
                          <span className={`num font-bold whitespace-nowrap ${a.amountHt < 0 ? "text-crit" : ""}`}>{a.amountHt > 0 ? "+" : ""}{dh(a.amountHt)}</span>
                          <span className={`pill ${a.status === "propose" ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>{t(`am_${a.status}`)}</span>
                        </summary>
                        <form action={saveAmendment} className="space-y-3 bg-sunk/60 px-3 pt-1 pb-3">
                          <input type="hidden" name="poId" value={po.id} /><input type="hidden" name="amendmentId" value={a.id} />
                          <AmendmentFields t={t} a={a} />
                          <div className="flex justify-between gap-2">
                            <ConfirmButton formAction={deleteAmendment} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                            <button className="btn btn-sm btn-primary">{tc("save")}</button>
                          </div>
                        </form>
                      </details>
                    ))}
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer py-1 text-sm font-semibold text-brand">+ {t("newAmendment")}</summary>
                    <form action={saveAmendment} className="mt-2 space-y-3"><input type="hidden" name="poId" value={po.id} /><AmendmentFields t={t} /><button className="btn btn-primary w-full">{t("addAmendment")}</button></form>
                  </details>
                </div>

                <details className="border-t border-line pt-3">
                  <summary className="cursor-pointer text-[13px] font-semibold text-muted">{t("editPo")}</summary>
                  <form action={savePo} className="mt-3 space-y-3">
                    <input type="hidden" name="projectId" value={id} /><input type="hidden" name="poId" value={po.id} />
                    <PoFields po={po} />
                    <textarea className="field text-sm" rows={2} name="notes" defaultValue={po.notes ?? ""} placeholder={t("note")} />
                    <div className="flex justify-between gap-2">
                      <ConfirmButton formAction={deletePo} message={t("confirmDeletePo")}>{t("deletePo")}</ConfirmButton>
                      <button className="btn btn-sm btn-primary">{tc("save")}</button>
                    </div>
                  </form>
                </details>
              </div>
            </details>
          </section>
        );
      })}

      <details id="nouveau" className="card scroll-mt-20">
        <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("newPo")}</summary>
        <form action={savePo} className="space-y-3 px-4 pb-4"><input type="hidden" name="projectId" value={id} /><PoFields /><button className="btn btn-primary w-full">{t("createPo")}</button></form>
      </details>

      {/* Compte prorata et TRC : le même tableau que le suivi Excel du site */}
      <section id="prorata" className="card scroll-mt-20 overflow-hidden">
        <header className="border-b border-line px-4 py-3">
          <h2 className="text-[15px] font-bold">{t("prorataTitle")}</h2>
          <p className="text-[13px] text-muted">{holder ? t("prorataHolderHint", { org: orgName.get(holder) ?? "" }) : t("prorataHint")}</p>
        </header>
        {rows.length === 0 && <p className="px-4 py-3 text-sm text-muted">{t("prorataEmpty")}</p>}
        {rows.map((r, i) => (
          <div key={r.po.id} className="border-b border-line px-4 py-3">
            <div className="flex items-baseline gap-3">
              <b className="min-w-0 flex-1 truncate text-sm">{orgName.get(r.po.orgId)}{(r.po.lotId || r.po.object) && <span className="font-normal text-muted"> · {r.po.lotId ? lotName.get(r.po.lotId) : r.po.object}</span>}</b>
              <span className="num text-[13px] whitespace-nowrap text-muted">{dh(table[i].ttc)} TTC</span>
            </div>
            <div className="num mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-[13px]">
              <span className="text-muted">{t("prorataPct", { pct: r.po.proratePct })} <b className="text-ink">{dh(table[i].prorataDue)}</b></span>
              <span className="text-muted">TRC <b className="text-ink">{dh(table[i].trcShare)}</b>{table[i].trcShare > 0 && <> · {table[i].trcRemaining > 0 ? t("trcRemaining", { v: dh(table[i].trcRemaining) }) : <span className="text-ok">{t("trcDone")}</span>}</>}</span>
            </div>
            {table[i].prorataDue > 0 && r.po.orgId !== holder && (
              <form action={setProrataPaid} className="mt-2 flex flex-wrap items-center gap-2">
                <input type="hidden" name="poId" value={r.po.id} />
                {r.s.prorataPaid ? (
                  <><span className="pill bg-ok-soft text-ok">{t("prorataPaidOn", { date: fmtDate(r.po.prorataPaidOn) })}</span><button name="paid" value="non" className="text-[13px] text-muted underline">{t("undo")}</button></>
                ) : (
                  <><input className="field !w-40 !py-1 text-sm" type="date" name="paidOn" defaultValue={on} aria-label={t("date")} /><button name="paid" value="oui" className="btn btn-sm">{t("prorataMarkPaid")}</button></>
                )}
              </form>
            )}
          </div>
        ))}
        {rows.length > 0 && (
          <dl className="border-b border-line bg-sunk/50 px-4 py-3 text-sm">
            <Line label={t("prorataTotal")} v={prorataDue} strong />
            <Line label={t("prorataCollected")} v={prorataCollected} tone="text-ok" />
            <Line label={t("trcTotal")} v={trcTotal} />
            {expenses > 0 && <Line label={t("expenses")} v={-expenses} />}
            {expenses > 0 && <Line label={t("prorataBalance")} v={round2(prorataCollected - expenses)} strong />}
          </dl>
        )}
        <details className="border-b border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand">{t("prorataSettings")}</summary>
          <form action={saveSiteProrata} className="grid grid-cols-2 gap-3 px-4 pb-4">
            <input type="hidden" name="projectId" value={id} />
            <div className="col-span-2 sm:col-span-1"><label className="label">{t("trcTotalLabel")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name="trcTotal" defaultValue={trcTotal || ""} placeholder="0" required /></div>
            <div className="col-span-2 sm:col-span-1"><label className="label">{t("prorataHolder")}</label>
              <select className="field" name="prorataHolderOrgId" defaultValue={holder ?? ""}><option value="">—</option>{companies.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
            <p className="col-span-2 text-[13px] text-muted">{t("prorataSettingsHint")}</p>
            <button className="btn btn-primary col-span-2">{tc("save")}</button>
          </form>
        </details>
        <details>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand">{t("expensesTitle", { n: exps.length })}</summary>
          {exps.map((e) => (
            <form key={e.id} action={deleteExpense} className="flex items-center gap-3 border-t border-line px-4 py-2 text-sm">
              <input type="hidden" name="expenseId" value={e.id} />
              <span className="min-w-0 flex-1"><span className="block truncate">{e.label}</span>{e.expenseDate && <span className="num block text-[12.5px] text-muted">{fmtDate(e.expenseDate)}</span>}</span>
              <Money v={e.amountHt} />
              <ConfirmButton className="text-muted hover:text-crit" message={tc("confirmDelete")}>×</ConfirmButton>
            </form>
          ))}
          <form action={saveExpense} className="grid grid-cols-2 gap-2 border-t border-line p-3 sm:grid-cols-[1fr_9rem_9rem_auto]">
            <input type="hidden" name="projectId" value={id} />
            <input className="field col-span-2 sm:col-span-1" name="label" placeholder={t("expenseLabel")} required minLength={2} />
            <input className="field" type="date" name="expenseDate" aria-label={t("date")} />
            <input className="field num" type="number" inputMode="decimal" step="0.01" min="0" name="amountHt" placeholder={t("expenseAmount")} required />
            <button className="btn col-span-2 sm:col-span-1">+ {t("addExpense")}</button>
          </form>
        </details>
      </section>
    </div>
  );
}

function AmendmentFields({ t, a }: { t: Awaited<ReturnType<typeof getTranslations>>; a?: { number: string | null; amendmentDate: string | null; object: string; amountHt: number; status: (typeof AMENDMENT_STATUS)[number] } }) {
  return (
    <>
      <div><label className="label">{t("object")}</label><input className="field" name="object" defaultValue={a?.object} required minLength={2} placeholder={t("amObjectPlaceholder")} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">{t("amAmount")}</label><input className="field num" type="number" inputMode="decimal" step="0.01" name="amountHt" defaultValue={a?.amountHt ?? ""} required /></div>
        <div><label className="label">{t("status")}</label><select className="field" name="status" defaultValue={a?.status ?? "propose"}>{AMENDMENT_STATUS.map((x) => <option key={x} value={x}>{t(`am_${x}`)}</option>)}</select></div>
        <div><label className="label">{t("amNumber")}</label><input className="field" name="number" defaultValue={a?.number ?? ""} /></div>
        <div><label className="label">{t("date")}</label><input className="field" type="date" name="amendmentDate" defaultValue={a?.amendmentDate ?? ""} /></div>
      </div>
      <p className="text-[13px] text-muted">{t("amHint")}</p>
    </>
  );
}
