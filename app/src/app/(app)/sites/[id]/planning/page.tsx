import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { saveTaskDates, shiftLot } from "@/app/actions";
import { db } from "@/db";
import { lots, organizations, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditWorks } from "@/lib/policy";
import { lotStats, plannedPct, today } from "@/lib/progress";
import { addDays, daysBetween } from "@/lib/templates";
import { fmtDate, pct } from "@/components/ui";
import { GanttScroll } from "@/components/client";
import { Icon } from "@/components/icons";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const LABEL = "sticky start-0 z-[2] w-[270px] flex-none border-e border-line px-2.5";
const VIEWS = ["toutes", "encours", "retard", "avenir", "terminees"] as const;
type View = (typeof VIEWS)[number];
type State = "done" | "late" | "behind" | "active" | "upcoming";
const TONE: Record<State, string> = { done: "bg-ok", late: "bg-crit", behind: "bg-warn", active: "bg-brand", upcoming: "bg-brand" };

/**
 * Planning du site.
 * Ordinateur : diagramme de Gantt. Téléphone : la même information en liste, une frise par tâche.
 * Dans les deux cas, toucher une tâche permet d'en changer les dates.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vue?: string; erreur?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const p = loaded.project;
  const [t, tc] = await Promise.all([getTranslations("planning"), getTranslations("common")]);
  const [ls, all, orgs] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(asc(tasks.sort)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
  ]);
  type Dated = (typeof all)[number] & { startDate: string; endDate: string };
  const tk = all.filter((x) => x.startDate && x.endDate) as Dated[];
  const undated = all.filter((x) => !x.startDate || !x.endDate);
  const editable = canEditWorks(user, loaded.ctx);
  const view: View = (VIEWS as readonly string[]).includes(sp.vue ?? "") ? (sp.vue as View) : "toutes";
  const back = view === "toutes" ? "" : `?vue=${view}`;
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const lotName = new Map(ls.map((l) => [l.id, l.name]));
  const on = today();
  const end = p.openingDate ?? p.targetOpeningDate;

  const stateOf = (y: Dated): State =>
    y.verified >= 100 ? "done" : y.endDate < on ? "late" : y.startDate > on ? "upcoming" : plannedPct(y, on) - y.verified > 20 ? "behind" : "active";
  const inView = (y: Dated) => {
    const s = stateOf(y);
    return view === "toutes" || (view === "encours" ? s === "active" || s === "behind" : view === "retard" ? s === "late" : view === "avenir" ? s === "upcoming" : s === "done");
  };
  const counts: Record<View, number> = {
    toutes: tk.length, encours: tk.filter((y) => ["active", "behind"].includes(stateOf(y))).length, retard: tk.filter((y) => stateOf(y) === "late").length,
    avenir: tk.filter((y) => stateOf(y) === "upcoming").length, terminees: tk.filter((y) => stateOf(y) === "done").length,
  };
  const shown = tk.filter(inView);

  /** Formulaire des dates d'une tâche, commun aux deux présentations. */
  const DatesForm = ({ task }: { task: (typeof all)[number] }) => (
    <form action={saveTaskDates} className="grid grid-cols-2 items-end gap-2 sm:flex">
      <input type="hidden" name="taskId" value={task.id} /><input type="hidden" name="back" value={back} />
      <div><label className="label">{t("start")}</label><input className="field" type="date" name="startDate" defaultValue={task.startDate ?? ""} /></div>
      <div><label className="label">{t("end")}</label><input className="field" type="date" name="endDate" defaultValue={task.endDate ?? ""} /></div>
      <button className="btn btn-primary col-span-2">{tc("save")}</button>
    </form>
  );

  if (!tk.length && !undated.length) {
    return <div className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-muted"><b className="mb-1 block text-base text-ink">{t("emptyTitle")}</b>{t("emptyText")}</div>;
  }

  // Axe du temps : du premier lundi à quelques jours après l'ouverture.
  let first = p.startDate ?? tk[0]?.startDate ?? on, last = end ?? tk[0]?.endDate ?? on;
  for (const x of tk) { if (x.startDate < first) first = x.startDate; if (x.endDate > last) last = x.endDate; }
  const dow = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7;
  const mn = addDays(first, -dow), days = daysBetween(mn, last) + 4;
  const px = days > 120 ? 9 : days > 56 ? 13 : 17, W = days * px;
  const x = (d: string) => daysBetween(mn, d) * px;
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => addDays(mn, i * 7));
  const months: { label: string; from: number; to: number }[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(mn, i), label = `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
    if (months.at(-1)?.label === label) months.at(-1)!.to = i + 1; else months.push({ label, from: i, to: i + 1 });
  }
  const todayIn = on >= mn && on <= addDays(mn, days);
  // Frise du téléphone : tout le chantier sur la largeur de l'écran, en pourcentage.
  const span = Math.max(daysBetween(first, last), 1);
  const at = (d: string) => Math.max(0, Math.min(100, (daysBetween(first, d) / span) * 100));
  const left = end && !p.openingDate ? daysBetween(on, end) : null;

  const grid = (
    <>
      {weeks.map((d) => <i key={d} className="absolute inset-y-0 border-s border-line/70" style={{ left: x(d) }} />)}
      {todayIn && <i className="absolute inset-y-0 z-[1] w-0.5 bg-crit" style={{ left: x(on) + px / 2 }} />}
      {end && <i className="absolute inset-y-0 z-[1] border-s-2 border-dashed border-ink" style={{ left: x(end) + px / 2 }} />}
    </>
  );
  const Bar = ({ a, b, fill, tone, lot, label }: { a: string; b: string; fill: number; tone: string; lot?: boolean; label: string }) => {
    const w = Math.max((daysBetween(a, b) + 1) * px, 6);
    return (
      <>
        <span className={`absolute overflow-hidden rounded-[4px] ${lot ? "top-[9px] h-2.5 bg-ink/15" : "top-[7px] h-4 bg-bar"}`} style={{ left: x(a), width: w }}>
          <i className={`absolute inset-y-0 left-0 ${tone}`} style={{ width: `${Math.max(0, Math.min(100, fill))}%` }} />
        </span>
        <span className={`num absolute top-[7px] ps-1.5 text-[11px] leading-4 whitespace-nowrap ${lot ? "font-bold" : "text-muted"}`} style={{ left: x(a) + w }}>{label}</span>
      </>
    );
  };
  const ShiftForm = ({ lotId }: { lotId: string }) => (
    <form action={shiftLot} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="lotId" value={lotId} /><input type="hidden" name="back" value={back} />
      <span className="text-[13px] text-muted">{t("shift")}</span>
      {[-7, -1, 1, 7].map((d) => <button key={d} name="days" value={d} className="btn btn-sm num">{d > 0 ? `+${d}` : d} j</button>)}
    </form>
  );

  return (
    <div className="space-y-3">
      {sp.erreur === "dates" && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("badDates")}</p>}

      {/* Le chantier d'un coup d'œil : du démarrage à l'ouverture, avec la date du jour. */}
      <section className="card p-4">
        <div className="flex items-end justify-between gap-3 text-[13px]">
          <div><div className="text-muted">{t("siteStart")}</div><b className="num">{fmtDate(first)}</b></div>
          {left != null && <b className={`num text-lg ${left < 0 ? "text-crit" : ""}`}>{left < 0 ? `+${-left} j` : `J-${left}`}</b>}
          <div className="text-end"><div className="text-muted">{t("legendOpening")}</div><b className="num">{fmtDate(end)}</b></div>
        </div>
        <div className="relative mt-2 h-2.5 rounded-full bg-bar">
          <div className="absolute inset-y-0 start-0 rounded-full bg-brand/30" style={{ width: `${at(on)}%` }} />
          {on >= first && on <= last && <div className="absolute -inset-y-1 w-0.5 bg-crit" style={{ insetInlineStart: `${at(on)}%` }} />}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-muted">
          <span>{t("todayIs", { date: fmtDate(on) })}</span>
          {editable && <Link href={`/sites/${id}/modifier`} className="font-semibold text-brand">{t("siteDates")}</Link>}
        </div>
      </section>

      <nav className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
        {VIEWS.map((v) => (
          <Link key={v} href={v === "toutes" ? "?" : `?vue=${v}`} className={`flex-none rounded-full border px-3 py-1.5 text-[13px] font-semibold ${view === v ? "border-ink bg-ink text-white" : v === "retard" && counts.retard ? "border-crit/40 bg-surface text-crit" : "border-line bg-surface text-muted"}`}>
            {t(`view_${v}`)} <span className="num opacity-70">{counts[v]}</span>
          </Link>
        ))}
      </nav>

      {shown.length === 0 && tk.length > 0 && <div className="rounded-2xl border border-dashed border-line px-5 py-7 text-center text-muted">{t("emptyView")}</div>}

      {/* ------------------------------------------------ Téléphone : liste avec une frise par tâche */}
      <div className="space-y-3 md:hidden">
        {ls.map((l) => {
          const mine = shown.filter((y) => y.lotId === l.id);
          if (!mine.length) return null;
          const lotAll = tk.filter((y) => y.lotId === l.id);
          const s = lotStats(lotAll, on);
          return (
            <section key={l.id} className="card overflow-hidden">
              <header className="flex items-center gap-3 border-b border-line bg-sunk/60 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-[15px]">{l.name}</b>
                  {l.contractorOrgId && <span className="block truncate text-[13px] text-muted">{orgName.get(l.contractorOrgId)}</span>}
                </div>
                <b className="num text-lg">{pct(s.verified)}</b>
              </header>
              {mine.map((y) => {
                const st = stateOf(y);
                const a = at(y.startDate), w = Math.max(at(y.endDate) - a, 2.5);
                const row = (
                  <>
                    <div className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-sm font-medium">{y.title}</span>
                      <b className={`num flex-none text-sm ${st === "done" ? "text-ok" : st === "late" ? "text-crit" : ""}`}>{pct(y.verified)}</b>
                    </div>
                    <div className="num mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted">
                      <span>{fmtDate(y.startDate, true)} → {fmtDate(y.endDate, true)}</span>
                      <span>· {t("nDays", { n: daysBetween(y.startDate, y.endDate) + 1 })}</span>
                      {st === "late" && <span className="font-semibold text-crit">· {t("lateBy", { n: daysBetween(y.endDate, on) })}</span>}
                      {st === "behind" && <span className="font-semibold text-warn">· {t("behind")}</span>}
                      {st === "upcoming" && <span>· {t("startsIn", { n: daysBetween(on, y.startDate) })}</span>}
                    </div>
                    <div className="relative mt-2 h-2.5 rounded-full bg-sunk">
                      <span className="absolute inset-y-0 overflow-hidden rounded-full bg-bar" style={{ insetInlineStart: `${a}%`, width: `${w}%` }}>
                        <i className={`absolute inset-y-0 start-0 ${TONE[st]}`} style={{ width: `${st === "done" ? 100 : y.verified}%` }} />
                      </span>
                      {on >= first && on <= last && <i className="absolute -inset-y-1 w-0.5 bg-crit" style={{ insetInlineStart: `${at(on)}%` }} />}
                    </div>
                  </>
                );
                if (!editable) return <div key={y.id} className="border-b border-line px-4 py-3 last:border-0">{row}</div>;
                return (
                  <details key={y.id} className="group/t border-b border-line last:border-0">
                    <summary className="cursor-pointer px-4 py-3 active:bg-sunk group-open/t:bg-sunk/60">{row}</summary>
                    <div className="space-y-2 bg-sunk/60 px-4 pb-4">
                      <DatesForm task={y} />
                      <Link href={`/sites/${id}/travaux#${l.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand">{t("openInWorks")}<Icon name="chevron" className="size-3.5" /></Link>
                    </div>
                  </details>
                );
              })}
              {editable && (
                <details className="border-t border-line">
                  <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-semibold text-muted">{t("shiftLot")}</summary>
                  <div className="px-4 pb-3"><ShiftForm lotId={l.id} /></div>
                </details>
              )}
            </section>
          );
        })}
      </div>

      {/* ------------------------------------------------ Ordinateur : diagramme de Gantt */}
      {shown.length > 0 && (
        <div className="hidden md:block">
          <div className="mb-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-bar" />{t("legendPlanned")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-brand" />{t("legendVerified")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-ok" />{t("legendDone")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-warn" />{t("behind")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-crit" />{t("legendLate")}</span>
            <span className="flex items-center gap-1.5"><i className="h-3.5 w-0.5 bg-crit" />{t("legendToday")}</span>
            {end && <span className="flex items-center gap-1.5"><i className="h-3.5 border-s-2 border-dashed border-ink" />{t("legendOpening")}</span>}
          </div>
          <GanttScroll todayX={todayIn ? x(on) : null} className="card max-h-[78vh] overflow-auto overscroll-x-contain">
            <div className="w-max min-w-full text-[13px]">
              <div className="sticky top-0 z-[4] bg-surface">
                <div className="flex h-6 border-b border-line">
                  <div className={`${LABEL} bg-surface`} />
                  <div className="relative flex-none" style={{ width: W }}>
                    {months.map((m) => <span key={m.label} className="absolute inset-y-0 truncate border-s border-line px-1.5 text-xs leading-6 font-bold capitalize" style={{ left: m.from * px, width: (m.to - m.from) * px }}>{m.label}</span>)}
                  </div>
                </div>
                <div className="flex h-6 border-b border-line">
                  <div className={`${LABEL} bg-surface text-[11px] leading-6 font-bold tracking-wider text-muted uppercase`}>{t("colLabel")}</div>
                  <div className="relative flex-none" style={{ width: W }}>
                    {weeks.map((d) => <span key={d} className="num absolute inset-y-0 border-s border-line ps-1 text-[11px] leading-6 text-muted" style={{ left: x(d) }}>{d.slice(8, 10)}</span>)}
                    {todayIn && <span className="num absolute top-0.5 z-[1] -translate-x-1/2 rounded bg-crit px-1 text-[10px] leading-4 font-bold text-white" style={{ left: x(on) + px / 2 }}>{t("todayShort")}</span>}
                  </div>
                </div>
              </div>
              {ls.map((l) => {
                const mine = shown.filter((y) => y.lotId === l.id);
                if (!mine.length) return null;
                const lotAll = tk.filter((y) => y.lotId === l.id);
                const a = lotAll.reduce((m, y) => (y.startDate < m ? y.startDate : m), lotAll[0].startDate);
                const b = lotAll.reduce((m, y) => (y.endDate > m ? y.endDate : m), lotAll[0].endDate);
                const s = lotStats(lotAll, on);
                const co = l.contractorOrgId ? orgName.get(l.contractorOrgId) : null;
                const lotRow = (
                  <>
                    <div className={`${LABEL} truncate bg-sunk leading-8 font-bold`} title={l.name}>{l.name}{co && <span className="font-normal text-muted"> · {co}</span>}</div>
                    <div className="relative flex-none" style={{ width: W }}>{grid}<Bar a={a} b={b} fill={s.verified} tone="bg-ink/60" lot label={pct(s.verified)} /></div>
                  </>
                );
                return (
                  <div key={l.id}>
                    {editable ? (
                      <details className="border-b border-line bg-sunk">
                        <summary className="flex h-8 cursor-pointer">{lotRow}</summary>
                        <div className="sticky start-0 w-[min(92vw,620px)] px-2.5 pb-2.5"><ShiftForm lotId={l.id} /></div>
                      </details>
                    ) : <div className="flex h-8 border-b border-line bg-sunk">{lotRow}</div>}
                    {mine.map((y) => {
                      const st = stateOf(y);
                      const taskRow = (
                        <>
                          <div className={`${LABEL} truncate bg-surface leading-[30px] ${st === "late" ? "text-crit" : ""}`} title={y.title}>{y.title}</div>
                          <div className="relative flex-none" style={{ width: W }} title={`${fmtDate(y.startDate)} → ${fmtDate(y.endDate)} — ${pct(y.verified)}`}>
                            {grid}<Bar a={y.startDate} b={y.endDate} fill={st === "done" ? 100 : y.verified} tone={TONE[st]} label={pct(y.verified)} />
                          </div>
                        </>
                      );
                      if (!editable) return <div key={y.id} className="flex h-[30px] border-b border-line">{taskRow}</div>;
                      return (
                        <details key={y.id} className="group/t border-b border-line">
                          <summary className="flex h-[30px] cursor-pointer hover:bg-sunk/40 group-open/t:bg-sunk/60">{taskRow}</summary>
                          <div className="sticky start-0 w-[min(92vw,620px)] bg-sunk/60 px-2.5 py-2.5"><DatesForm task={y} /></div>
                        </details>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </GanttScroll>
        </div>
      )}

      {/* Tâches sans dates : elles n'apparaissent dans le planning qu'une fois planifiées. */}
      {undated.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="eyebrow px-4 pt-3.5 pb-1">{t("undatedTitle", { n: undated.length })}</h2>
          {undated.map((y) => (
            editable ? (
              <details key={y.id} className="group/t border-b border-line last:border-0">
                <summary className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm active:bg-sunk group-open/t:bg-sunk/60">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{y.title}</span><span className="block truncate text-[12.5px] text-muted">{lotName.get(y.lotId)}</span></span>
                  <span className="text-[13px] font-semibold text-brand">{t("schedule")}</span>
                </summary>
                <div className="bg-sunk/60 px-4 pb-4"><DatesForm task={y} /></div>
              </details>
            ) : <div key={y.id} className="border-b border-line px-4 py-2.5 text-sm last:border-0">{y.title}<span className="block text-[12.5px] text-muted">{lotName.get(y.lotId)}</span></div>
          ))}
        </section>
      )}

      {editable && <p className="text-[13px] text-muted">{t("howTo")}</p>}
    </div>
  );
}
