import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { lots, organizations, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditWorks } from "@/lib/policy";
import { lotStats, plannedPct, today } from "@/lib/progress";
import { addDays, daysBetween } from "@/lib/templates";
import { fmtDate, pct } from "@/components/ui";
import { GanttScroll } from "@/components/client";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
// Colonne des libellés : étroite sur téléphone pour laisser la place au diagramme.
const LABEL = "sticky start-0 z-[2] w-[136px] flex-none border-e border-line px-2.5 sm:w-[270px]";

/** Diagramme de Gantt du site : une barre par tâche, regroupées par lot, sur un axe en jours. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const p = loaded.project;
  const t = await getTranslations("planning");
  const [ls, all, orgs] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(asc(tasks.sort)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
  ]);
  const tk = all.filter((x) => x.startDate && x.endDate) as ((typeof all)[number] & { startDate: string; endDate: string })[];
  const editable = canEditWorks(user, loaded.ctx);
  if (!tk.length) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-muted">
        <b className="mb-1 block text-base text-ink">{t("emptyTitle")}</b>{t("emptyText")}
        {editable && <div className="mt-4"><Link href={`/sites/${id}/modifier`} className="btn btn-primary">{t("setDates")}</Link></div>}
      </div>
    );
  }
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const on = today();
  const end = p.openingDate ?? p.targetOpeningDate;
  // L'axe commence un lundi et couvre tout le chantier, jusqu'à quelques jours après l'ouverture.
  let first = p.startDate ?? tk[0].startDate, last = end ?? tk[0].endDate;
  for (const x of tk) { if (x.startDate < first) first = x.startDate; if (x.endDate > last) last = x.endDate; }
  const dow = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7;
  const mn = addDays(first, -dow), days = daysBetween(mn, last) + 4;
  // Un chantier type (deux mois) tient en entier sur un écran d'ordinateur ; au-delà, le diagramme défile.
  const px = days > 120 ? 9 : days > 56 ? 13 : 17, W = days * px;
  const x = (d: string) => daysBetween(mn, d) * px;
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => addDays(mn, i * 7));
  const months: { label: string; from: number; to: number }[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(mn, i), label = `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
    if (months.at(-1)?.label === label) months.at(-1)!.to = i + 1; else months.push({ label, from: i, to: i + 1 });
  }
  const todayIn = on >= mn && on <= addDays(mn, days);
  const stats = { done: tk.filter((y) => y.verified >= 100).length, late: tk.filter((y) => y.endDate < on && y.verified < 100).length };

  // Fond commun à toutes les lignes : semaines, aujourd'hui, ouverture.
  const grid = (
    <>
      {weeks.map((d) => <i key={d} className="absolute inset-y-0 border-s border-line/70" style={{ left: x(d) }} />)}
      {todayIn && <i className="absolute inset-y-0 z-[1] w-0.5 bg-crit" style={{ left: x(on) + px / 2 }} />}
      {end && <i className="absolute inset-y-0 z-[1] border-s-2 border-dashed border-ink" style={{ left: x(end) + px / 2 }} />}
    </>
  );
  const Bar = ({ a, b, fill, tone, lot, label, title }: { a: string; b: string; fill: number; tone: string; lot?: boolean; label: string; title: string }) => {
    const w = Math.max((daysBetween(a, b) + 1) * px, 6);
    return (
      <>
        <span title={title} className={`absolute overflow-hidden rounded-[4px] ${lot ? "top-[9px] h-2.5 bg-ink/15" : "top-[7px] h-4 bg-bar"}`} style={{ left: x(a), width: w }}>
          <i className={`absolute inset-y-0 left-0 ${tone}`} style={{ width: `${Math.max(0, Math.min(100, fill))}%` }} />
        </span>
        <span className={`num absolute top-[7px] ps-1.5 text-[11px] leading-4 whitespace-nowrap ${lot ? "font-bold" : "text-muted"}`} style={{ left: x(a) + w }}>{label}</span>
      </>
    );
  };

  return (
    <>
      <div className="mb-3 grid grid-cols-3 gap-2.5 sm:max-w-xl">
        {([[String(tk.length), t("kTasks"), ""], [String(stats.done), t("kDone"), "text-ok"], [String(stats.late), t("kLate"), stats.late ? "text-crit" : ""]] as [string, string, string][]).map(([v, l, tone]) => (
          <div key={l} className="card px-3 py-2.5"><div className={`num text-xl leading-tight font-bold ${tone}`}>{v}</div><div className="text-xs text-muted">{l}</div></div>
        ))}
      </div>
      <div className="mb-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-bar" />{t("legendPlanned")}</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-brand" />{t("legendVerified")}</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-ok" />{t("legendDone")}</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-crit" />{t("legendLate")}</span>
        <span className="flex items-center gap-1.5"><i className="h-3.5 w-0.5 bg-crit" />{t("legendToday")}</span>
        {end && <span className="flex items-center gap-1.5"><i className="h-3.5 border-s-2 border-dashed border-ink" />{t("legendOpening")} <b className="num text-ink">{fmtDate(end)}</b></span>}
      </div>

      <GanttScroll todayX={todayIn ? x(on) : null} className="card max-h-[78vh] overflow-auto overscroll-x-contain">
        <div className="w-max min-w-full text-[13px]">
          {/* En-tête collé : mois puis semaines (date du lundi). */}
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
            const mine = tk.filter((y) => y.lotId === l.id);
            if (!mine.length) return null;
            const a = mine.reduce((m, y) => (y.startDate < m ? y.startDate : m), mine[0].startDate);
            const b = mine.reduce((m, y) => (y.endDate > m ? y.endDate : m), mine[0].endDate);
            const s = lotStats(mine, on);
            const co = l.contractorOrgId ? orgName.get(l.contractorOrgId) : null;
            return (
              <div key={l.id}>
                <div className="flex h-8 border-b border-line bg-sunk">
                  <div className={`${LABEL} truncate bg-sunk leading-8 font-bold`} title={l.name}>{l.name}{co && <span className="hidden font-normal text-muted sm:inline"> · {co}</span>}</div>
                  <div className="relative flex-none" style={{ width: W }}>{grid}<Bar a={a} b={b} fill={s.verified} tone="bg-ink/60" lot label={pct(s.verified)} title={l.name} /></div>
                </div>
                {mine.map((y) => {
                  const done = y.verified >= 100, late = y.endDate < on && !done, behind = !late && !done && plannedPct(y, on) - y.verified > 20;
                  return (
                    <div key={y.id} className="flex h-[30px] border-b border-line hover:bg-sunk/40">
                      <div className={`${LABEL} truncate bg-surface leading-[30px] ${late ? "text-crit" : ""}`} title={y.title}>
                        {editable ? <Link href={`/sites/${id}/travaux#${l.id}`} className="hover:underline">{y.title}</Link> : y.title}
                      </div>
                      <div className="relative flex-none" style={{ width: W }}>
                        {grid}
                        <Bar a={y.startDate} b={y.endDate} fill={done ? 100 : y.verified} tone={done ? "bg-ok" : late ? "bg-crit" : behind ? "bg-warn" : "bg-brand"}
                          label={pct(y.verified)} title={`${y.title} — ${fmtDate(y.startDate)} → ${fmtDate(y.endDate)} — ${pct(y.verified)}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </GanttScroll>
      <p className="mt-2 text-[13px] text-muted">
        {t("hint")}{all.length > tk.length && <> {t("undated", { n: all.length - tk.length })}</>}
      </p>
    </>
  );
}
