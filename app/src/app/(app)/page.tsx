import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { dashboard } from "@/lib/queries";
import { dh } from "@/lib/finance";
import { financeTotals } from "@/lib/finance-queries";
import { isChattalManager, isStaff } from "@/lib/policy";
import { today } from "@/lib/progress";
import { daysBetween } from "@/lib/templates";
import { PhasePill, ProgressBar, STEP_DOT, fmtDate } from "@/components/ui";
import { Icon } from "@/components/icons";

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
  const reserves = rows.reduce((n, r) => n + r.openReserves, 0);
  // Finances : uniquement les sites que l'utilisateur pilote.
  const fin = await financeTotals(rows.filter((r) => isStaff(user, r.ctx)).map((r) => r.project.id));
  const canCreate = isChattalManager(user) || (user.orgType === "client" && user.access === "manager");

  /** Les trois dossiers qui conditionnent l'ouverture, en pastilles : un coup d'œil suffit. */
  const Dossiers = ({ r }: { r: Row }) => r.dossiers.length === 0 ? null : (
    <div className="flex flex-wrap gap-1.5">
      {r.dossiers.map(({ dossier, summary }) => (
        <span key={dossier.id} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${summary.blocked || summary.overdue ? "border-crit/30 bg-crit-soft text-crit" : "border-line text-muted"}`}>
          <span className={`size-1.5 rounded-full ${STEP_DOT[summary.state]}`} />{td(dossier.type)}
          <span className="num opacity-70">{summary.done}/{summary.total}</span>
        </span>
      ))}
    </div>
  );

  const ActiveCard = ({ r }: { r: Row }) => {
    const p = r.project;
    const left = p.targetOpeningDate ? daysBetween(on, p.targetOpeningDate) : null;
    return (
      <Link href={`/sites/${p.id}`} className="card flex flex-col gap-3.5 p-4 transition active:scale-[.99] hover:border-brand">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-bold">{p.name}</h3>
            <div className="truncate text-[13px] text-muted">{[r.clientName, p.city].filter(Boolean).join(" · ")}</div>
          </div>
          <PhasePill phase={p.phase} label={tp(p.phase)} />
        </div>
        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <span className="num text-4xl leading-none font-bold">{Math.round(r.stats.verified)}<span className="text-lg"> %</span></span>
            <span className="text-end text-[13px] leading-tight text-muted">
              {p.targetOpeningDate ? <>{t("opening")}<br /><b className={`num ${left != null && left < 0 ? "text-crit" : left != null && left < 10 ? "text-warn" : "text-ink"}`}>{fmtDate(p.targetOpeningDate)} · {left != null && left < 0 ? t("lateBy", { n: -left }) : t("daysLeft", { n: left ?? 0 })}</b></> : t("noOpeningDate")}
            </span>
          </div>
          <ProgressBar verified={r.stats.verified} planned={p.startDate ? r.stats.planned : null} />
        </div>
        <Dossiers r={r} />
        {(r.stats.late > 0 || r.openReserves > 0) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px]">
            {r.stats.late > 0 && <span className="font-semibold text-crit">{t("lateTasks", { n: r.stats.late })}</span>}
            {r.openReserves > 0 && <span className="text-muted">{t("openReserves", { n: r.openReserves })}</span>}
          </div>
        )}
      </Link>
    );
  };

  /** Site ouvert ou clôturé : une ligne suffit. */
  const CompactRow = ({ r }: { r: Row }) => (
    <Link href={`/sites/${r.project.id}`} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-sunk/50 active:bg-sunk">
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[15px]">{r.project.name}</b>
        <span className="num block truncate text-[13px] text-muted">{[r.project.city, r.project.openingDate ? `${t("openedOn")} ${fmtDate(r.project.openingDate)}` : null].filter(Boolean).join(" · ")}</span>
      </div>
      {r.openReserves > 0 && <span className="pill bg-warn-soft text-warn">{r.openReserves}</span>}
      <span className="hidden sm:block"><Dossiers r={r} /></span>
      <Icon name="chevron" className="size-4 text-muted" />
    </Link>
  );

  const Kpi = ({ v, l, alert }: { v: number; l: string; alert?: boolean }) => (
    <div className="px-2 py-3.5 text-center">
      <div className={`num text-[26px] leading-none font-bold ${alert && v > 0 ? "text-crit" : ""}`}>{v}</div>
      <div className="mt-1 text-[11.5px] leading-tight text-muted">{l}</div>
    </div>
  );

  return (
    <>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="eyebrow truncate">{user.orgName}</div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
        </div>
        {canCreate && <Link href="/sites/nouveau" className="btn btn-primary">+ {t("newSite")}</Link>}
      </div>
      <div className="card mt-4 grid grid-cols-4 divide-x divide-line rtl:divide-x-reverse">
        <Kpi v={active.length} l={t("kpiActive")} />
        <Kpi v={opened.length} l={t("kpiOpened")} />
        <Kpi v={reserves} l={t("kpiReserves")} />
        <Kpi v={blocked} l={t("kpiBlocked")} alert />
      </div>
      {fin.count > 0 && (
        <div className="card mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-[13px]">
          <b className="text-sm">{t("finTitle")}</b>
          <span className="text-muted">{t("finContract")} <b className="num text-ink">{dh(fin.contract, false)}</b></span>
          <span className="text-muted">{t("finBilled")} <b className="num text-ink">{dh(fin.billed, false)}</b></span>
          <span className="text-muted">{t("finPaid")} <b className="num text-ok">{dh(fin.paid, false)}</b></span>
          {fin.toPay > 0 && <span className="text-muted">{t("finToPay")} <b className="num text-brand">{dh(fin.toPay, false)}</b></span>}
          <span className="text-muted">{t("finUnit")}</span>
        </div>
      )}
      {rows.length === 0 && <div className="mt-8 rounded-2xl border border-dashed border-line p-8 text-center text-muted">{t("empty")}</div>}
      {active.length > 0 && (
        <section className="mt-7">
          <h2 className="mb-3 text-[15px] font-bold">{t("active")} <span className="num font-normal text-muted">{active.length}</span></h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{active.map((r) => <ActiveCard key={r.project.id} r={r} />)}</div>
        </section>
      )}
      {[[t("opened"), opened], [t("closed"), closed]].map(([title, list]) => (list as Row[]).length === 0 ? null : (
        <section key={title as string} className="mt-7">
          <h2 className="mb-3 text-[15px] font-bold">{title as string} <span className="num font-normal text-muted">{(list as Row[]).length}</span></h2>
          <div className="card overflow-hidden">{(list as Row[]).map((r) => <CompactRow key={r.project.id} r={r} />)}</div>
        </section>
      ))}
    </>
  );
}
