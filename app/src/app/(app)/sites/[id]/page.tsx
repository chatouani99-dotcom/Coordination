import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import {
  dailyLogs, documents, dossierSteps, dossiers, lots, meetingActions, meetings, organizations, progressUpdates, projectMembers, reserves, tasks,
} from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { dh } from "@/lib/finance";
import { siteFinance } from "@/lib/finance-queries";
import { canSeeDossier, isStaff } from "@/lib/policy";
import { projectStats, today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { localDate, longDateTime } from "@/lib/time";
import { HealthPill, ProgressBar, STEP_DOT, dossierSummary, fmtDate, health, pct } from "@/components/ui";
import { Icon } from "@/components/icons";

const count = sql<number>`count(*)`;
const SEV = { majeure: "bg-crit", moyenne: "bg-warn", mineure: "bg-info" } as const;

/** Page d'un site : tout l'essentiel d'un coup d'œil, puis une entrée vers chaque rubrique. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, th, tr] = await Promise.all([getTranslations("site"), getTranslations("health"), getTranslations("reserve")]);
  const staff = isStaff(user, ctx);
  const [ls, tk, ds, steps, openRes, [docs], [next], [last], [team], [pend], [acts], orgs] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)), db.select().from(tasks).where(eq(tasks.projectId, id)),
    db.select().from(dossiers).where(eq(dossiers.projectId, id)), db.select().from(dossierSteps).where(eq(dossierSteps.projectId, id)),
    db.select().from(reserves).where(and(eq(reserves.projectId, id), ne(reserves.status, "levee"))).orderBy(asc(reserves.dueDate)),
    db.select({ n: count }).from(documents).where(and(eq(documents.projectId, id), isNull(documents.entityType))),
    db.select().from(meetings).where(and(eq(meetings.projectId, id), eq(meetings.status, "planifiee"), gt(meetings.startsAt, new Date()))).orderBy(asc(meetings.startsAt)).limit(1),
    db.select({ d: dailyLogs.logDate }).from(dailyLogs).where(eq(dailyLogs.projectId, id)).orderBy(desc(dailyLogs.logDate)).limit(1),
    db.select({ n: count }).from(projectMembers).where(eq(projectMembers.projectId, id)),
    db.select({ n: count }).from(progressUpdates).where(and(eq(progressUpdates.projectId, id), eq(progressUpdates.status, "soumis"))),
    db.select({ n: count }).from(meetingActions).where(and(eq(meetingActions.projectId, id), eq(meetingActions.done, false))),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const on = today();
  const stats = projectStats(ls, tk, on);
  const opened = p.phase === "apres_ouverture" || p.phase === "cloture";
  const dated = !!p.startDate && tk.some((x) => x.startDate);
  const left = !opened && p.targetOpeningDate ? daysBetween(on, p.targetOpeningDate) : null;
  const hv = health(stats.verified, stats.planned, { opened, dated });
  const visible = ds.filter((d) => canSeeDossier(user, ctx, d)).sort((a, b) => a.sort - b.sort)
    .map((d) => ({ d, steps: steps.filter((x) => x.dossierId === d.id).sort((a, b) => a.sort - b.sort), s: dossierSummary(steps.filter((x) => x.dossierId === d.id), on) }));
  const dPending = visible.filter((x) => x.s.state !== "fait");
  const dAlert = visible.filter((x) => x.s.blocked || x.s.overdue);
  const toCheck = openRes.filter((r) => r.status === "a_verifier").length;
  const pending = Number(pend.n), nRes = openRes.length, nActs = Number(acts.n);
  const base = `/sites/${id}`;
  const fin = staff ? await siteFinance(id) : null;

  // Ce qui demande une action maintenant, du plus bloquant au moins urgent.
  const todo: { href: string; text: string; tone: string }[] = [
    ...dAlert.map((x) => ({ href: `${base}/dossiers#${x.d.id}`, text: t("todoDossier", { title: x.d.title, step: x.s.current?.title ?? "" }), tone: "bg-crit" })),
    ...(staff && pending ? [{ href: `${base}/validations`, text: t("todoPending", { n: pending }), tone: "bg-brand" }] : []),
    ...(staff && toCheck ? [{ href: `${base}/reserves?etat=a_verifier`, text: t("todoReserves", { n: toCheck }), tone: "bg-info" }] : []),
    ...(stats.late ? [{ href: `${base}/travaux`, text: t("lateTasks", { n: stats.late }), tone: "bg-crit" }] : []),
    ...(next ? [{ href: `${base}/reunions/${next.id}`, text: t("todoMeeting", { title: next.title, when: longDateTime(next.startsAt) }), tone: "bg-ok" }] : []),
    ...(nActs ? [{ href: `${base}/reunions`, text: t("todoActions", { n: nActs }), tone: "bg-warn" }] : []),
  ];

  const tiles: { href: string; icon: string; label: string; value: string; sub?: string; tone?: string }[] = [
    { href: `${base}/travaux`, icon: "works", label: t("tabWorks"), value: pct(stats.verified), sub: t("nTasks", { n: tk.length }), tone: stats.late ? "text-crit" : "" },
    { href: `${base}/planning`, icon: "planning", label: t("tabPlanning"), value: left == null ? "—" : left < 0 ? `+${-left} j` : `J-${left}`, sub: dated ? t("plannedShort", { pct: Math.round(stats.planned) }) : t("noDates"), tone: left != null && left < 0 ? "text-crit" : "" },
    { href: `${base}/reserves`, icon: "reserves", label: t("tabReserves"), value: String(nRes), sub: toCheck ? t("nToCheck", { n: toCheck }) : t("openShort"), tone: nRes ? "text-warn" : "" },
    { href: `${base}/dossiers`, icon: "dossiers", label: t("tabDossiers"), value: `${visible.length - dPending.length}/${visible.length}`, sub: dAlert.length ? t("nBlocked", { n: dAlert.length }) : t("doneShort"), tone: dAlert.length ? "text-crit" : "" },
    { href: `${base}/documents`, icon: "documents", label: t("tabDocuments"), value: String(Number(docs.n)) },
    { href: `${base}/reunions`, icon: "meetings", label: t("tabMeetings"), value: next ? fmtDate(localDate(next.startsAt), true) : "—", sub: nActs ? t("nActions", { n: nActs }) : next ? t("nextShort") : undefined },
    { href: `${base}/journal`, icon: "journal", label: t("tabJournal"), value: last ? fmtDate(last.d, true) : "—", sub: last ? t("lastVisit") : undefined },
    { href: `${base}/rapports`, icon: "reports", label: t("tabReports"), value: "PDF", sub: "WhatsApp" },
    { href: `${base}/equipe`, icon: "team", label: t("tabTeam"), value: String(Number(team.n)) },
    // Rubrique réservée au pilotage : la tuile n'existe pas pour les autres profils.
    ...(fin ? [{ href: `${base}/finances`, icon: "finances", label: t("tabFinances"), value: fin.contract ? pct(fin.billedPct) : "—", sub: fin.toPay ? t("finToPay", { amount: dh(fin.toPay, false) }) : fin.contract ? t("finBilled") : t("finEmpty"), tone: fin.ahead ? "text-crit" : "" }] : []),
  ];

  return (
    <div className="space-y-4">
      {/* L'état du site en une lecture. */}
      <section className="card p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="eyebrow">{t("progress")}</div>
            <div className="num text-5xl leading-none font-bold sm:text-6xl">{Math.round(stats.verified)}<span className="text-2xl"> %</span></div>
          </div>
          <div className="text-end text-[13px] leading-snug">
            <div className="mb-1.5"><HealthPill value={hv} labels={{ done: th("done"), crit: th("crit"), warn: th("warn"), ok: th("ok") }} /></div>
            <div className="text-muted">{opened ? t("opening") : t("targetOpening")}</div>
            <b className={`num text-[15px] ${left != null && left < 0 ? "text-crit" : ""}`}>{fmtDate(opened ? p.openingDate : p.targetOpeningDate)}{left != null && <> · {left < 0 ? t("lateBy", { n: -left }) : t("daysLeft", { n: left })}</>}</b>
          </div>
        </div>
        <div className="mt-3"><ProgressBar verified={stats.verified} planned={dated && !opened ? stats.planned : null} /></div>
        <div className="mt-3.5 grid grid-cols-4 divide-x divide-line border-t border-line pt-3 text-center rtl:divide-x-reverse">
          {([[dated && !opened ? pct(stats.planned) : "—", t("statPlanned"), ""], [String(stats.late), t("statLate"), stats.late ? "text-crit" : ""], [String(nRes), t("statReserves"), nRes ? "text-warn" : ""], [String(dPending.length), t("statDossiers"), ""]] as [string, string, string][]).map(([v, l, tone]) => (
            <div key={l} className="px-1"><div className={`num text-xl leading-tight font-bold ${tone}`}>{v}</div><div className="text-[11.5px] leading-tight text-muted">{l}</div></div>
          ))}
        </div>
      </section>

      {todo.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("todoTitle")}</h2>
          {todo.map((x) => (
            <Link key={x.href + x.text} href={x.href} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 hover:bg-sunk/50 active:bg-sunk">
              <span className={`size-2 flex-none rounded-full ${x.tone}`} /><span className="min-w-0 flex-1">{x.text}</span><Icon name="chevron" className="size-4 text-muted" />
            </Link>
          ))}
        </section>
      )}

      <nav className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((x) => (
          <Link key={x.href} href={x.href} className="card flex items-center gap-3 p-3.5 transition hover:border-brand active:bg-sunk">
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand-soft text-brand"><Icon name={x.icon} /></span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] text-muted">{x.label}</span>
              <b className={`num block truncate text-[17px] leading-tight ${x.tone ?? ""}`}>{x.value}</b>
              {x.sub && <span className="block truncate text-xs text-muted">{x.sub}</span>}
            </span>
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("byLot")}</h2>
          {ls.map((l) => {
            const s = stats.byLot.get(l.id)!;
            const late = tk.filter((x) => x.lotId === l.id && x.endDate && x.endDate < on && x.verified < 100).length;
            return (
              <Link key={l.id} href={`${base}/travaux#${l.id}`} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 hover:bg-sunk/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{l.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">{l.contractorOrgId ? orgName.get(l.contractorOrgId) : t("unassigned")}{late > 0 && <span className="font-semibold text-crit"> · {t("nLate", { n: late })}</span>}</span>
                </span>
                <span className="w-16 flex-none sm:w-28"><ProgressBar verified={s.verified} planned={dated ? s.planned : null} /></span>
                <b className="num w-11 flex-none text-end">{pct(s.verified)}</b>
              </Link>
            );
          })}
        </section>

        <div className="space-y-4">
          {visible.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("tabDossiers")}</h2>
              {visible.map(({ d, steps: st, s }) => (
                <Link key={d.id} href={`${base}/dossiers#${d.id}`} className="block border-b border-line px-4 py-2.5 last:border-0 hover:bg-sunk/50">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                    <span className="num text-[13px] text-muted">{s.done}/{s.total}</span>
                  </div>
                  <div className="my-1 flex gap-1">{st.map((x) => <span key={x.id} className={`h-1 flex-1 rounded-full ${STEP_DOT[x.status]}`} />)}</div>
                  <div className={`truncate text-[12.5px] ${s.blocked || s.overdue ? "font-semibold text-crit" : "text-muted"}`}>{s.state === "fait" ? t("allStepsDone") : s.current?.title}</div>
                </Link>
              ))}
            </section>
          )}
          {openRes.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("openReservesTitle", { n: openRes.length })}</h2>
              {openRes.slice(0, 5).map((r) => (
                <Link key={r.id} href={`${base}/reserves`} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 hover:bg-sunk/50">
                  <span className={`h-8 w-1 flex-none rounded-full ${SEV[r.severity]}`} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title}</span>
                    <span className="block truncate text-[12.5px] text-muted">{tr(`st_${r.status}`)}{r.dueDate && <span className={r.dueDate < on ? "font-semibold text-crit" : ""}> · {fmtDate(r.dueDate)}</span>}</span></span>
                </Link>
              ))}
            </section>
          )}
          {(p.kickoffDate || p.startDate || p.notes) && (
            <section className="card p-4">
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
    </div>
  );
}
