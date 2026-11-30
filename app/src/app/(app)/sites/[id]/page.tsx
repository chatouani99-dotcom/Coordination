import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { dailyLogs, documents, dossierSteps, dossiers, lots, meetings, projectMembers, reserves, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canSeeDossier } from "@/lib/policy";
import { projectStats, today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { localDate } from "@/lib/time";
import { ProgressBar, STEP_DOT, STEP_TONE, dossierSummary, fmtDate, pct } from "@/components/ui";
import { Icon } from "@/components/icons";

const count = sql<number>`count(*)`;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, ts] = await Promise.all([getTranslations("site"), getTranslations("stepStatus")]);
  const [ls, tk, ds, steps, [res], [docs], [next], [last], [team]] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)), db.select().from(tasks).where(eq(tasks.projectId, id)),
    db.select().from(dossiers).where(eq(dossiers.projectId, id)), db.select().from(dossierSteps).where(eq(dossierSteps.projectId, id)),
    db.select({ n: count }).from(reserves).where(and(eq(reserves.projectId, id), ne(reserves.status, "levee"))),
    db.select({ n: count }).from(documents).where(and(eq(documents.projectId, id), isNull(documents.entityType))),
    db.select({ at: meetings.startsAt }).from(meetings).where(and(eq(meetings.projectId, id), eq(meetings.status, "planifiee"), gt(meetings.startsAt, new Date()))).orderBy(asc(meetings.startsAt)).limit(1),
    db.select({ d: dailyLogs.logDate }).from(dailyLogs).where(eq(dailyLogs.projectId, id)).orderBy(desc(dailyLogs.logDate)).limit(1),
    db.select({ n: count }).from(projectMembers).where(eq(projectMembers.projectId, id)),
  ]);
  const on = today();
  const stats = projectStats(ls, tk, on);
  const visible = ds.filter((d) => canSeeDossier(user, ctx, d)).sort((a, b) => a.sort - b.sort)
    .map((d) => ({ d, s: dossierSummary(steps.filter((x) => x.dossierId === d.id), on) }));
  const pending = visible.filter((x) => x.s.state !== "fait").length;
  const alert = visible.some((x) => x.s.blocked || x.s.overdue);
  const isOpen = p.phase === "apres_ouverture" || p.phase === "cloture";
  const left = !isOpen && p.targetOpeningDate ? daysBetween(on, p.targetOpeningDate) : null;
  const base = `/sites/${id}`;
  const key = visible.filter((x) => ["autorisation", "electricite", "eau"].includes(x.d.type));

  const tiles: { href: string; icon: string; label: string; value: string; tone?: string }[] = [
    { href: `${base}/travaux`, icon: "works", label: t("tabWorks"), value: pct(stats.verified), tone: stats.late ? "text-crit" : "" },
    { href: `${base}/reserves`, icon: "reserves", label: t("tabReserves"), value: String(Number(res.n)), tone: Number(res.n) ? "text-warn" : "" },
    { href: `${base}/dossiers`, icon: "dossiers", label: t("tabDossiers"), value: t("nPending", { n: pending }), tone: alert ? "text-crit" : "" },
    { href: `${base}/documents`, icon: "documents", label: t("tabDocuments"), value: String(Number(docs.n)) },
    { href: `${base}/reunions`, icon: "meetings", label: t("tabMeetings"), value: next ? fmtDate(localDate(next.at), true) : "—" },
    { href: `${base}/journal`, icon: "journal", label: t("tabJournal"), value: last ? fmtDate(last.d, true) : "—" },
    { href: `${base}/rapports`, icon: "reports", label: t("tabReports"), value: "PDF" },
    { href: `${base}/equipe`, icon: "team", label: t("tabTeam"), value: String(Number(team.n)) },
  ];

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="mb-2 flex items-end justify-between gap-3">
          <div>
            <div className="eyebrow">{t("progress")}</div>
            <div className="num text-5xl leading-none font-bold">{Math.round(stats.verified)}<span className="text-2xl"> %</span></div>
          </div>
          <div className="text-end text-[13px] leading-snug text-muted">
            {isOpen ? <>{t("opening")}<br /><b className="num text-ink">{fmtDate(p.openingDate)}</b></>
              : p.targetOpeningDate ? <>{t("targetOpening")}<br /><b className={`num ${left != null && left < 0 ? "text-crit" : "text-ink"}`}>{fmtDate(p.targetOpeningDate)}{left != null && <> · {left < 0 ? t("lateBy", { n: -left }) : t("daysLeft", { n: left })}</>}</b></>
              : t("noOpeningDate")}
          </div>
        </div>
        <ProgressBar verified={stats.verified} planned={p.startDate ? stats.planned : null} />
        {(p.startDate || stats.late > 0) && (
          <div className="num mt-2 flex flex-wrap gap-x-4 text-[13px] text-muted">
            {p.startDate && <span>{t("plannedToday", { pct: Math.round(stats.planned) })}</span>}
            {stats.late > 0 && <span className="font-semibold text-crit">{t("lateTasks", { n: stats.late })}</span>}
          </div>
        )}
      </section>

      {/* Téléphone : les rubriques du site, une touche chacune. */}
      <nav className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:hidden">
        {tiles.map((x) => (
          <Link key={x.href} href={x.href} className="card flex items-center gap-3 p-3.5 active:bg-sunk">
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand-soft text-brand"><Icon name={x.icon} /></span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] text-muted">{x.label}</span>
              <b className={`num block truncate text-[17px] leading-tight ${x.tone ?? ""}`}>{x.value}</b>
            </span>
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        {key.length > 0 && (
          <section className="card overflow-hidden lg:order-2">
            <h2 className="eyebrow px-4 pt-4 pb-1">{t("keyDossiers")}</h2>
            {key.map(({ d, s }) => (
              <Link key={d.id} href={`${base}/dossiers#${d.id}`} className="block border-b border-line px-4 py-3 last:border-0 hover:bg-sunk/50 active:bg-sunk">
                <div className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 truncate text-sm">{d.title}</b>
                  <span className={`pill ${STEP_TONE[s.state]}`}>{ts(s.state)}</span>
                </div>
                <div className="my-1.5 flex gap-1">
                  {steps.filter((x) => x.dossierId === d.id).sort((a, b) => a.sort - b.sort).map((x) => <span key={x.id} className={`h-1.5 flex-1 rounded-full ${STEP_DOT[x.status]}`} />)}
                </div>
                <div className={`truncate text-[13px] ${s.blocked || s.overdue ? "font-semibold text-crit" : "text-muted"}`}>{s.state === "fait" ? t("allStepsDone") : s.current?.title}</div>
              </Link>
            ))}
          </section>
        )}
        <section className="card overflow-hidden lg:order-1 lg:col-span-2">
          <h2 className="eyebrow px-4 pt-4 pb-1">{t("byLot")}</h2>
          <ul>
            {ls.map((l) => {
              const s = stats.byLot.get(l.id)!;
              return (
                <li key={l.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0">
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  <span className="w-16 flex-none sm:w-28"><ProgressBar verified={s.verified} planned={p.startDate ? s.planned : null} /></span>
                  <b className="num w-11 flex-none text-end">{pct(s.verified)}</b>
                </li>
              );
            })}
          </ul>
          <Link href={`${base}/travaux`} className="flex items-center justify-between border-t border-line px-4 py-3 text-sm font-semibold text-brand">{t("seeWorks")}<Icon name="chevron" className="size-4" /></Link>
        </section>
        {(p.kickoffDate || p.startDate || p.notes) && (
          <section className="card p-4 lg:order-3">
            <h2 className="eyebrow mb-2">{t("keyDates")}</h2>
            <dl className="space-y-1.5 text-sm">
              {([[t("kickoff"), p.kickoffDate], [t("start"), p.startDate], [t("targetOpening"), p.targetOpeningDate], [t("opening"), p.openingDate]] as [string, string | null][])
                .filter(([, d]) => d).map(([label, d]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="num font-semibold">{fmtDate(d)}</dd></div>)}
            </dl>
            {p.notes && <p className="mt-3 border-t border-line pt-3 text-sm whitespace-pre-line">{p.notes}</p>}
          </section>
        )}
      </div>
    </div>
  );
}
