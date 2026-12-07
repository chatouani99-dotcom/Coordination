import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { lots, organizations, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditWorks } from "@/lib/policy";
import { lotStats, today } from "@/lib/progress";
import { addDays, daysBetween } from "@/lib/templates";
import { fmtDate, pct } from "@/components/ui";

const LABEL = 250; // largeur de la colonne des libellés, en pixels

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
  if (!tk.length) {
    return (
      <div className="rounded-[10px] border-[1.5px] border-dashed border-line px-5 py-8 text-center text-muted">
        <b className="mb-1 block text-base text-ink">{t("emptyTitle")}</b>{t("emptyText")}
        {canEditWorks(user, loaded.ctx) && <div className="mt-4"><Link href={`/sites/${id}/modifier`} className="btn btn-primary">{t("setDates")}</Link></div>}
      </div>
    );
  }
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const end = p.openingDate ?? p.targetOpeningDate;
  let mn = p.startDate ?? tk[0].startDate, mx = end ?? tk[0].endDate;
  for (const x of tk) { if (x.startDate < mn) mn = x.startDate; if (x.endDate > mx) mx = x.endDate; }
  const days = daysBetween(mn, mx) + 2, px = days > 90 ? 10 : days > 60 ? 14 : 18, W = days * px;
  const x = (d: string) => daysBetween(mn, d) * px;
  const on = today();
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => i * 7);
  // Repères communs à toutes les lignes : aujourd'hui et la date d'ouverture.
  const marks = (
    <>
      {on >= mn && on <= mx && <i className="absolute inset-y-0 z-[1] w-0.5 bg-crit" style={{ insetInlineStart: x(on) }} />}
      {end && <i className="absolute inset-y-0 z-[1] border-s-2 border-dashed border-ink" style={{ insetInlineStart: x(end) }} />}
    </>
  );
  const Bar = ({ a, b, fill, late, lot, title }: { a: string; b: string; fill: number; late?: boolean; lot?: boolean; title: string }) => (
    <span title={title} className={`absolute top-2 h-3.5 overflow-hidden rounded-[3px] ${lot ? "bg-line" : "bg-bar"} ${late ? "outline outline-[1.5px] outline-crit" : ""}`}
      style={{ insetInlineStart: x(a), width: Math.max((daysBetween(a, b) + 1) * px, 4) }}>
      <i className="absolute inset-y-0 start-0 bg-brand" style={{ width: `${Math.max(0, Math.min(100, fill))}%` }} />
    </span>
  );
  const sticky = "sticky start-0 z-[2] flex-none overflow-hidden border-e border-line px-2.5 py-1.5 text-[13px] text-ellipsis whitespace-nowrap";

  return (
    <>
      <div className="mb-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><i className="h-2 w-[18px] rounded-sm bg-bar" />{t("legendPlanned")}</span>
        <span className="flex items-center gap-1.5"><i className="h-2 w-[18px] rounded-sm bg-brand" />{t("legendVerified")}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-0.5 bg-crit" />{t("legendToday")}</span>
        {end && <span className="flex items-center gap-1.5"><i className="h-3 border-s-2 border-dashed border-ink" />{t("legendOpening")}</span>}
      </div>
      <div className="card overflow-x-auto" dir="ltr">
        <div style={{ width: W + LABEL }}>
          <div className="sticky top-0 z-[3] flex min-h-7 bg-surface">
            <div className={`${sticky} bg-surface !text-[11.5px] font-bold tracking-[.06em] text-muted uppercase`} style={{ width: LABEL }}>{t("colLabel")}</div>
            <div className="relative flex-none" style={{ width: W }}>
              {weeks.map((d) => <span key={d} className="num absolute inset-y-0 border-s border-line px-1 py-1.5 text-[11px] text-muted" style={{ insetInlineStart: d * px }}>{fmtDate(addDays(mn, d), true)}</span>)}
            </div>
          </div>
          {ls.map((l) => {
            const mine = tk.filter((y) => y.lotId === l.id);
            if (!mine.length) return null;
            const a = mine.reduce((m, y) => (y.startDate < m ? y.startDate : m), mine[0].startDate);
            const b = mine.reduce((m, y) => (y.endDate > m ? y.endDate : m), mine[0].endDate);
            const name = `${l.name}${l.contractorOrgId ? ` · ${orgName.get(l.contractorOrgId)}` : ""}`;
            return (
              <div key={l.id}>
                <div className="flex min-h-[30px] border-t border-line bg-sunk font-bold">
                  <div className={`${sticky} bg-sunk`} style={{ width: LABEL }} title={name}>{name}</div>
                  <div className="relative flex-none" style={{ width: W }}>{marks}<Bar a={a} b={b} fill={lotStats(mine, on).verified} lot title={name} /></div>
                </div>
                {mine.map((y) => (
                  <div key={y.id} className="flex min-h-[30px] border-t border-line">
                    <div className={`${sticky} bg-surface`} style={{ width: LABEL }} title={y.title}>{y.title}</div>
                    <div className="relative flex-none" style={{ width: W }}>
                      {marks}
                      <Bar a={y.startDate} b={y.endDate} fill={y.verified} late={y.endDate < on && y.verified < 100} title={`${y.title} — ${fmtDate(y.startDate)} → ${fmtDate(y.endDate)} — ${pct(y.verified)}`} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {all.length > tk.length && <p className="mt-2 text-[13px] text-muted">{t("undated", { n: all.length - tk.length })}</p>}
    </>
  );
}
