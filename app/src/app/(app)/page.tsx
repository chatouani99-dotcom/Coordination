import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { dashboard } from "@/lib/queries";
import { isChattalManager } from "@/lib/policy";
import { today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { PhasePill, ProgressBar, STEP_DOT, fmtDate } from "@/components/ui";

type Row = Awaited<ReturnType<typeof dashboard>>[number];

export default async function Page() {
  const user = await requireUser();
  const [t, tp, td] = await Promise.all([getTranslations("dash"), getTranslations("phase"), getTranslations("dossierType")]);
  const rows = await dashboard(user);
  const on = today();
  const active = rows.filter((r) => !["apres_ouverture", "cloture"].includes(r.project.phase))
    .sort((a, b) => (a.project.targetOpeningDate ?? "9").localeCompare(b.project.targetOpeningDate ?? "9"));
  const opened = rows.filter((r) => r.project.phase === "apres_ouverture")
    .sort((a, b) => (b.project.openingDate ?? "").localeCompare(a.project.openingDate ?? ""));
  const closed = rows.filter((r) => r.project.phase === "cloture");
  const blocked = rows.reduce((n, r) => n + r.dossiers.filter((d) => d.summary.blocked || d.summary.overdue).length, 0);
  const pendingDossiers = rows.reduce((n, r) => n + r.dossiers.filter((d) => d.summary.state !== "fait").length, 0);
  const canCreate = isChattalManager(user) || (user.orgType === "client" && user.access === "manager");

  const Card = ({ r }: { r: Row }) => {
    const p = r.project;
    const isOpen = p.phase === "apres_ouverture" || p.phase === "cloture";
    const left = !isOpen && p.targetOpeningDate ? daysBetween(on, p.targetOpeningDate) : null;
    return (
      <Link href={`/sites/${p.id}`} className="card flex flex-col gap-3 p-4 transition hover:border-brand">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-bold">{p.name}</h3>
            <div className="text-[13px] text-muted">{[r.clientName, p.city].filter(Boolean).join(" · ")}</div>
          </div>
          <PhasePill phase={p.phase} label={tp(p.phase)} />
        </div>
        {!isOpen && (
          <div>
            <div className="mb-1.5 flex items-end justify-between gap-2">
              <span className="num text-3xl leading-none font-bold">{Math.round(r.stats.verified)}<span className="text-base"> %</span></span>
              <span className="num text-[13px] text-muted">{t("planned", { pct: Math.round(r.stats.planned) })}</span>
            </div>
            <ProgressBar verified={r.stats.verified} planned={r.stats.planned} />
          </div>
        )}
        <div className="flex justify-between gap-2 text-[13px]">
          <span>{isOpen ? t("openedOn") : t("opening")} <b className="num">{fmtDate(isOpen ? p.openingDate : p.targetOpeningDate)}</b></span>
          {left != null && <span className={`num font-semibold ${left < 0 ? "text-crit" : left < 10 ? "text-warn" : "text-muted"}`}>{left < 0 ? t("lateBy", { n: -left }) : t("daysLeft", { n: left })}</span>}
        </div>
        {r.dossiers.length > 0 && (
          <ul className="space-y-1 border-t border-line pt-3 text-[13px]">
            {r.dossiers.map(({ dossier, summary }) => (
              <li key={dossier.id} className="flex items-center gap-2">
                <span className={`size-2 flex-none rounded-full ${STEP_DOT[summary.state]}`} />
                <span className="font-semibold">{td(dossier.type)}</span>
                <span className={`min-w-0 flex-1 truncate ${summary.blocked || summary.overdue ? "font-semibold text-crit" : "text-muted"}`}>
                  {summary.state === "fait" ? t("dossierDone") : summary.current?.title}
                </span>
                <span className="num text-muted">{summary.done}/{summary.total}</span>
              </li>
            ))}
          </ul>
        )}
        {(r.stats.late > 0 || r.openReserves > 0) && (
          <div className="flex gap-3 text-[13px] text-muted">
            {r.stats.late > 0 && !isOpen && <span className="font-semibold text-crit">{t("lateTasks", { n: r.stats.late })}</span>}
            {r.openReserves > 0 && <span>{t("openReserves", { n: r.openReserves })}</span>}
          </div>
        )}
      </Link>
    );
  };

  const Kpi = ({ v, l, alert }: { v: number; l: string; alert?: boolean }) => (
    <div className="card px-4 py-3">
      <div className={`num text-3xl leading-tight font-bold ${alert ? "text-crit" : ""}`}>{v}</div>
      <div className="text-[13px] text-muted">{l}</div>
    </div>
  );
  const Section = ({ title, list }: { title: string; list: Row[] }) => list.length === 0 ? null : (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">{title} <span className="num text-muted">({list.length})</span></h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((r) => <Card key={r.project.id} r={r} />)}</div>
    </section>
  );

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <div className="eyebrow">{user.orgName}</div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
        </div>
        {canCreate && <Link href="/sites/nouveau" className="btn btn-primary">+ {t("newSite")}</Link>}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi v={active.length} l={t("kpiActive")} />
        <Kpi v={opened.length} l={t("kpiOpened")} />
        <Kpi v={pendingDossiers} l={t("kpiDossiers")} />
        <Kpi v={blocked} l={t("kpiBlocked")} alert={blocked > 0} />
      </div>
      {rows.length === 0 && <div className="mt-8 rounded-xl border border-dashed border-line p-8 text-center text-muted">{t("empty")}</div>}
      <Section title={t("active")} list={active} />
      <Section title={t("opened")} list={opened} />
      <Section title={t("closed")} list={closed} />
    </>
  );
}
