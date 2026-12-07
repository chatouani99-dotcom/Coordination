import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { dashboard } from "@/lib/queries";
import { isChattalManager, isStaff } from "@/lib/policy";
import { today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { HealthPill, ProgressBar, STEP_DOT, fmtDate, health, pct } from "@/components/ui";

type Row = Awaited<ReturnType<typeof dashboard>>[number];

export default async function Page() {
  const user = await requireUser();
  const [t, td, th] = await Promise.all([getTranslations("dash"), getTranslations("dossierType"), getTranslations("health")]);
  const rows = await dashboard(user);
  const on = today();
  const hl = { done: th("done"), crit: th("crit"), warn: th("warn"), ok: th("ok") };
  const isOpen = (r: Row) => r.project.phase === "apres_ouverture" || r.project.phase === "cloture";
  const healthOf = (r: Row) => health(r.stats.verified, r.stats.planned, { opened: isOpen(r), dated: r.dated });
  const leftOf = (r: Row) => (!isOpen(r) && r.project.targetOpeningDate ? daysBetween(on, r.project.targetOpeningDate) : null);
  const active = rows.filter((r) => !isOpen(r)).sort((a, b) => (a.project.targetOpeningDate ?? "9").localeCompare(b.project.targetOpeningDate ?? "9"));
  const opened = rows.filter(isOpen).sort((a, b) => (b.project.openingDate ?? "").localeCompare(a.project.openingDate ?? ""));
  const staffAny = rows.some((r) => isStaff(user, r.ctx));
  const kLate = active.filter((r) => healthOf(r) === "crit").length;
  const kPending = rows.reduce((n, r) => n + r.pending, 0);
  const kReserves = rows.reduce((n, r) => n + r.openReserves, 0);
  const kSoon = active.filter((r) => { const l = leftOf(r); return l != null && l >= 0 && l <= 30; }).length;
  const kBlocked = rows.reduce((n, r) => n + r.dossiers.filter((d) => d.summary.blocked || d.summary.overdue).length, 0);
  const canCreate = isChattalManager(user) || (user.orgType === "client" && user.access === "manager");
  const due = active.flatMap((r) => r.dueSoon.map((d) => ({ ...d, site: r.project.name }))).sort((a, b) => a.task.endDate!.localeCompare(b.task.endDate!)).slice(0, 14);

  const Kpi = ({ v, l, alert }: { v: number; l: string; alert?: boolean }) => (
    <div className="card px-3.5 py-3">
      <div className={`display num text-[28px] leading-[1.1] font-extrabold ${alert && v > 0 ? "text-crit" : ""}`}>{v}</div>
      <div className="mt-0.5 text-[12.5px] text-muted">{l}</div>
    </div>
  );

  const Card = ({ r }: { r: Row }) => {
    const p = r.project, open = isOpen(r), left = leftOf(r);
    return (
      <Link href={`/sites/${p.id}/travaux`} className="card flex flex-col gap-2.5 p-4 hover:border-brand">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[17px] font-bold">{p.name}</h3>
          <HealthPill value={healthOf(r)} labels={hl} />
        </div>
        <div className="text-[13px] text-muted">{[r.clientName, p.city].filter(Boolean).join(" · ")} · <span className="num">{p.code}</span></div>
        <div className="flex items-end gap-2.5">
          <div className="display num text-[30px] leading-none font-extrabold">{Math.round(r.stats.verified)}<span className="text-base"> %</span></div>
          <div className="pb-0.5 text-[13px] text-muted">{t("verified")}{r.dated && !open ? ` · ${t("planned", { pct: Math.round(r.stats.planned) })}` : ""}</div>
        </div>
        <ProgressBar verified={r.stats.verified} planned={r.dated && !open ? r.stats.planned : null} />
        <div className="flex justify-between gap-2 text-[13px]">
          <span>{open ? t("openedOn") : t("opening")} <b className="num">{fmtDate(open ? p.openingDate : p.targetOpeningDate)}</b></span>
          {left != null && <span className={`num ${left < 0 ? "font-semibold text-crit" : left < 7 ? "" : "text-muted"}`}>{left < 0 ? t("lateBy", { n: -left }) : t("daysLeft", { n: left })}</span>}
        </div>
        {r.dossiers.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted">
            {r.dossiers.map(({ dossier, summary }) => (
              <span key={dossier.id} className={`inline-flex items-center gap-1.5 ${summary.blocked || summary.overdue ? "font-semibold text-crit" : ""}`}>
                <i className={`size-1.5 rounded-full ${STEP_DOT[summary.state]}`} />{td(dossier.type)} <span className="num">{summary.done}/{summary.total}</span>
              </span>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px] text-muted">
          <span>{t("lateTasks", { n: r.stats.late })}</span><span>{t("openReserves", { n: r.openReserves })}</span>
          {r.pending > 0 && isStaff(user, r.ctx) && <span className="font-bold text-brand">{t("toValidate", { n: r.pending })}</span>}
        </div>
      </Link>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="eyebrow">{user.orgName}</div>
          <h1 className="text-[28px] leading-tight font-extrabold">{t("title")}</h1>
        </div>
        {canCreate && <Link href="/sites/nouveau" className="btn btn-primary">+ {t("newSite")}</Link>}
      </div>
      <div className="mt-4 mb-5 grid grid-cols-2 gap-2.5 md:grid-cols-5">
        <Kpi v={active.length} l={t("kpiActive")} />
        <Kpi v={kLate} l={t("kpiLate")} alert />
        {staffAny ? <Kpi v={kPending} l={t("kpiPending")} alert /> : <Kpi v={opened.length} l={t("kpiOpened")} />}
        <Kpi v={kReserves} l={t("kpiReserves")} alert />
        <div className="col-span-2 md:col-span-1"><Kpi v={staffAny ? kBlocked : kSoon} l={staffAny ? t("kpiBlocked") : t("kpiSoon")} alert={staffAny} /></div>
      </div>

      {rows.length === 0 && <div className="rounded-[10px] border-[1.5px] border-dashed border-line px-5 py-7 text-center text-muted">{t("empty")}</div>}
      {active.length > 0 && (
        <>
          <h2 className="mb-3 text-[19px] font-bold">{t("active")}</h2>
          <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(310px,1fr))]">{active.map((r) => <Card key={r.project.id} r={r} />)}</div>
        </>
      )}

      {due.length > 0 && (
        <>
          <h2 className="mt-7 mb-3 text-[19px] font-bold">{t("priorities")}</h2>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-sm">
              <thead><tr><th className="th text-start">{t("colDue")}</th><th className="th text-start">{t("colSite")}</th><th className="th text-start">{t("colLot")}</th><th className="th text-start">{t("colTask")}</th><th className="th text-end">{t("colVerified")}</th></tr></thead>
              <tbody>
                {due.map(({ task, lot, site }) => (
                  <tr key={task.id} className="border-t border-line">
                    <td className={`num px-2.5 py-2 ${task.endDate! < on ? "font-semibold text-crit shadow-[inset_3px_0_0_var(--color-crit)]" : ""}`}>{fmtDate(task.endDate, true)}</td>
                    <td className="px-2.5 py-2">{site}</td><td className="px-2.5 py-2">{lot?.name}</td><td className="px-2.5 py-2">{task.title}</td>
                    <td className="num px-2.5 py-2 text-end">{pct(task.verified)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {opened.length > 0 && (
        <>
          <h2 className="mt-7 mb-3 text-[19px] font-bold">{t("opened")}</h2>
          <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(310px,1fr))]">{opened.map((r) => <Card key={r.project.id} r={r} />)}</div>
        </>
      )}
    </>
  );
}
