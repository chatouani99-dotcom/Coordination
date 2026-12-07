import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { lots, organizations, progressUpdates, reserves, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { isStaff } from "@/lib/policy";
import { projectStats, today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { HealthPill, ProgressBar, fmtDate, health } from "@/components/ui";
import { SiteTabs } from "@/components/site-nav";

const count = sql<number>`count(*)`;

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, tp, th] = await Promise.all([getTranslations("site"), getTranslations("phase"), getTranslations("health")]);
  const base = `/sites/${p.id}`;
  const staff = isStaff(user, ctx);
  const [ls, tk, [res], [pend], [client]] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)), db.select().from(tasks).where(eq(tasks.projectId, id)),
    db.select({ n: count }).from(reserves).where(and(eq(reserves.projectId, id), ne(reserves.status, "levee"))),
    db.select({ n: count }).from(progressUpdates).where(and(eq(progressUpdates.projectId, id), eq(progressUpdates.status, "soumis"))),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, p.clientOrgId)),
  ]);
  const on = today();
  const stats = projectStats(ls, tk, on);
  const opened = p.phase === "apres_ouverture" || p.phase === "cloture";
  const dated = !!p.startDate && tk.some((x) => x.startDate);
  const target = opened ? p.openingDate : p.targetOpeningDate;
  const left = !opened && p.targetOpeningDate ? daysBetween(on, p.targetOpeningDate) : null;
  const sections = [
    { key: "works", href: `${base}/travaux`, label: t("tabWorks") },
    { key: "planning", href: `${base}/planning`, label: t("tabPlanning") },
    ...(staff ? [{ key: "validations", href: `${base}/validations`, label: t("tabValidations"), count: Number(pend.n) }] : []),
    { key: "reserves", href: `${base}/reserves`, label: t("tabReserves"), count: Number(res.n) },
    { key: "dossiers", href: `${base}/dossiers`, label: t("tabDossiers") },
    { key: "documents", href: `${base}/documents`, label: t("tabDocuments") },
    { key: "meetings", href: `${base}/reunions`, label: t("tabMeetings"), prefix: true },
    { key: "journal", href: `${base}/journal`, label: t("tabJournal") },
    { key: "reports", href: `${base}/rapports`, label: t("tabReports") },
    { key: "team", href: `${base}/equipe`, label: t("tabTeam") },
  ];
  const Stat = ({ v, l, tone = "" }: { v: string; l: string; tone?: string }) => (
    <div><div className={`display num text-[22px] leading-none font-extrabold ${tone}`}>{v}</div><div className="mt-0.5 text-xs text-muted">{l}</div></div>
  );
  return (
    <>
      <div className="mb-2 flex items-center gap-1.5 text-[13px] text-muted">
        <Link href="/" className="hover:text-ink">{t("crumb")}</Link><span>/</span><span>{client?.name}</span>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="text-sm text-muted">{[p.format, p.city, tp(p.phase)].filter(Boolean).join(" · ")}</div>
          <h1 className="text-[22px] leading-tight font-extrabold sm:text-[26px]">{p.name}</h1>
        </div>
        {staff && <Link href={`${base}/modifier`} className="btn btn-sm ms-auto sm:hidden">{t("edit")}</Link>}
        <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 sm:ms-auto sm:w-auto">
          <Stat v={`${Math.round(stats.verified)} %`} l={t("statVerified")} />
          {dated && !opened && <Stat v={`${Math.round(stats.planned)} %`} l={t("statPlanned")} />}
          <Stat v={target ? fmtDate(target, true) : "—"} tone={left != null && left < 0 ? "text-crit" : ""}
            l={opened ? t("statOpened") : left == null ? t("statOpening") : `${t("statOpening")} · ${left < 0 ? `+${-left} j` : `J-${left}`}`} />
          <HealthPill value={health(stats.verified, stats.planned, { opened, dated })} labels={{ done: th("done"), crit: th("crit"), warn: th("warn"), ok: th("ok") }} />
          {staff && <Link href={`${base}/modifier`} className="btn btn-sm hidden sm:inline-flex">{t("edit")}</Link>}
        </div>
      </div>
      <div className="mt-3 mb-1"><ProgressBar verified={stats.verified} planned={dated && !opened ? stats.planned : null} /></div>
      <SiteTabs sections={sections} />
      {children}
    </>
  );
}
