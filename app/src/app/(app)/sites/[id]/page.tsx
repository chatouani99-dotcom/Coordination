import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { dossierSteps, dossiers, lots, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canSeeDossier } from "@/lib/policy";
import { projectStats, today } from "@/lib/progress";
import { ProgressBar, STEP_DOT, STEP_TONE, dossierSummary, fmtDate, pct } from "@/components/ui";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, ts] = await Promise.all([getTranslations("site"), getTranslations("stepStatus")]);
  const [ls, tk, ds, steps] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)), db.select().from(tasks).where(eq(tasks.projectId, id)),
    db.select().from(dossiers).where(eq(dossiers.projectId, id)), db.select().from(dossierSteps).where(eq(dossierSteps.projectId, id)),
  ]);
  const on = today();
  const stats = projectStats(ls, tk, on);
  const visible = ds.filter((d) => canSeeDossier(user, ctx, d)).sort((a, b) => a.sort - b.sort);
  const dates: [string, string | null][] = [
    [t("kickoff"), p.kickoffDate], [t("start"), p.startDate], [t("targetOpening"), p.targetOpeningDate], [t("opening"), p.openingDate],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="card p-4 lg:col-span-2">
        <h2 className="eyebrow mb-3">{t("progress")}</h2>
        <div className="mb-2 flex items-end gap-4">
          <span className="num text-4xl leading-none font-bold">{pct(stats.verified)}</span>
          <span className="num text-sm text-muted">{t("plannedToday", { pct: Math.round(stats.planned) })}</span>
          {stats.late > 0 && <span className="num text-sm font-semibold text-crit">{t("lateTasks", { n: stats.late })}</span>}
        </div>
        <ProgressBar verified={stats.verified} planned={stats.planned} />
        <ul className="mt-4 divide-y divide-line">
          {ls.sort((a, b) => a.sort - b.sort).map((l) => {
            const s = stats.byLot.get(l.id)!;
            return (
              <li key={l.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="num w-11 flex-none rounded bg-sunk px-1 py-0.5 text-center text-[11px] text-muted">{l.code}</span>
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="hidden w-28 sm:block"><ProgressBar verified={s.verified} planned={s.planned} /></span>
                <b className="num w-12 text-end">{pct(s.verified)}</b>
              </li>
            );
          })}
        </ul>
        <Link href={`/sites/${id}/travaux`} className="mt-3 inline-block text-sm font-semibold text-brand">{t("seeWorks")} →</Link>
      </section>
      <div className="space-y-4">
        <section className="card p-4">
          <h2 className="eyebrow mb-2">{t("keyDates")}</h2>
          <dl className="space-y-1.5 text-sm">
            {dates.map(([label, d]) => (
              <div key={label} className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="num font-semibold">{fmtDate(d)}</dd></div>
            ))}
          </dl>
          {p.notes && <p className="mt-3 border-t border-line pt-3 text-sm whitespace-pre-line">{p.notes}</p>}
        </section>
        {visible.map((d) => {
          const s = dossierSummary(steps.filter((x) => x.dossierId === d.id), on);
          return (
            <Link key={d.id} href={`/sites/${id}/dossiers#${d.id}`} className="card block p-4 transition hover:border-brand">
              <div className="mb-2 flex items-start justify-between gap-2">
                <h2 className="text-[15px] font-bold">{d.title}</h2>
                <span className={`pill ${STEP_TONE[s.state]}`}>{ts(s.state)}</span>
              </div>
              <div className="mb-2 flex gap-1">
                {steps.filter((x) => x.dossierId === d.id).sort((a, b) => a.sort - b.sort).map((x) => (
                  <span key={x.id} title={x.title} className={`h-1.5 flex-1 rounded-full ${STEP_DOT[x.status]}`} />
                ))}
              </div>
              <div className="text-[13px] text-muted">
                {s.state === "fait" ? t("allStepsDone") : <>{t("currentStep")} : <b className={s.blocked || s.overdue ? "text-crit" : "text-ink"}>{s.current?.title}</b></>}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
