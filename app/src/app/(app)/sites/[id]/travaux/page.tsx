import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { declareProgress, deleteTask, recordConstat, saveLot, saveTask } from "@/app/actions";
import { db } from "@/db";
import { PRIORITIES, lots, organizations, progressUpdates, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canDeclareProgress, canEditWorks } from "@/lib/policy";
import { plannedPct, today } from "@/lib/progress";
import { ProgressBar, fmtDate, pct } from "@/components/ui";
import { ConfirmButton } from "@/components/client";
import { Icon } from "@/components/icons";

// Colonnes : Travaux | Début | Fin | Prévu | Validé | Déclaré | action. Sur téléphone : Travaux | Validé | action.
const GRID = "grid grid-cols-[minmax(0,1fr)_3.75rem_auto] items-start gap-x-2 lg:grid-cols-[minmax(0,1fr)_4.25rem_4.25rem_4.5rem_4.5rem_4.75rem_6.75rem]";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  const { erreur } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const editable = canEditWorks(user, loaded.ctx);
  const [t, tc] = await Promise.all([getTranslations("works"), getTranslations("common")]);
  const [ls, tk, orgs, pending] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(asc(tasks.sort)),
    db.select().from(organizations).where(inArray(organizations.type, ["entreprise", "bet"])).orderBy(asc(organizations.name)),
    db.select().from(progressUpdates).where(and(eq(progressUpdates.projectId, id), eq(progressUpdates.status, "soumis"))),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const declared = new Map(pending.map((u) => [u.taskId, u]));
  const on = today();
  const dated = tk.some((x) => x.startDate);

  const OrgSelect = ({ name, type, value }: { name: string; type: "entreprise" | "bet"; value: string | null }) => (
    <select className="field" name={name} defaultValue={value ?? ""}>
      <option value="">{t("unassigned")}</option>
      {orgs.filter((o) => o.type === type).map((o) => <option key={o.id} value={o.id}>{o.name}{o.trade ? ` — ${o.trade}` : ""}</option>)}
    </select>
  );
  const TaskFields = ({ task }: { task?: (typeof tk)[number] }) => (
    <>
      <div><label className="label">{t("taskTitle")}</label><input className="field" name="title" defaultValue={task?.title} required minLength={2} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div><label className="label">{t("startDate")}</label><input className="field" type="date" name="startDate" defaultValue={task?.startDate ?? ""} /></div>
        <div><label className="label">{t("endDate")}</label><input className="field" type="date" name="endDate" defaultValue={task?.endDate ?? ""} /></div>
        <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={task?.weight ?? 1} required /></div>
        <div><label className="label">{t("responsible")}</label><input className="field" name="responsible" defaultValue={task?.responsible ?? ""} placeholder={t("responsiblePlaceholder")} /></div>
        <div><label className="label">{t("priority")}</label>
          <select className="field" name="priority" defaultValue={task?.priority ?? "normale"}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}</select></div>
        <div><label className="label">{t("zone")}</label><input className="field" name="zone" defaultValue={task?.zone ?? ""} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isExtra" defaultChecked={task ? task.isExtra : true} /> {t("isExtra")}</label>
    </>
  );
  const LotFields = ({ lot }: { lot?: (typeof ls)[number] }) => (
    <div className="grid gap-3 sm:grid-cols-[5rem_1fr_1fr_1fr_5rem]">
      <div><label className="label">{t("lotCode")}</label><input className="field" name="code" defaultValue={lot?.code ?? ""} /></div>
      <div><label className="label">{t("lotName")}</label><input className="field" name="name" defaultValue={lot?.name} required minLength={2} /></div>
      <div><label className="label">{t("contractor")}</label><OrgSelect name="contractorOrgId" type="entreprise" value={lot?.contractorOrgId ?? null} /></div>
      <div><label className="label">{t("bet")}</label><OrgSelect name="betOrgId" type="bet" value={lot?.betOrgId ?? null} /></div>
      <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={lot?.weight ?? 1} required /></div>
    </div>
  );

  return (
    <div>
      {erreur === "dates" && <p role="alert" className="mb-3 rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("badDates")}</p>}
      {editable && pending.length > 0 && (
        <Link href={`/sites/${id}/validations`} className="mb-3 flex items-center gap-3 rounded-2xl bg-brand px-4 py-3 text-sm font-semibold text-white">
          <span className="min-w-0 flex-1">{t("pendingBanner", { n: pending.length })}</span><Icon name="chevron" className="size-4" />
        </Link>
      )}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><i className="h-2 w-[18px] rounded-sm bg-brand" />{t("legendVerified")}</span>
        <span className="flex items-center gap-1.5"><i className="hatch h-2 w-[18px] rounded-sm" />{t("legendDeclared")}</span>
        {dated && <span className="flex items-center gap-1.5"><i className="h-3 w-0.5 bg-ink" />{t("legendPlanned")}</span>}
      </div>

      {ls.map((l) => {
        const mine = tk.filter((x) => x.lotId === l.id);
        const canDeclare = canDeclareProgress(user, loaded.ctx, l);
        let w = 0, v = 0, r = 0, pl = 0;
        for (const x of mine) { w += x.weight; v += x.weight * x.verified; r += x.weight * (declared.get(x.id)?.pct ?? x.verified); pl += x.weight * plannedPct(x, on); }
        const s = w ? { v: v / w, r: r / w, pl: pl / w } : { v: 0, r: 0, pl: 0 };
        return (
          <section key={l.id} id={l.id} className="card mb-3 scroll-mt-20 overflow-hidden">
            {/* Tous les lots sont dépliés : la liste complète des travaux se lit d'un seul trait. */}
            <details open className="group/lot">
              <summary className="flex cursor-pointer items-center gap-3 px-3.5 py-3 hover:bg-sunk/40">
                <span className="code hidden sm:inline">{l.code ?? "LOT"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15.5px] font-bold">{l.name}</span>
                  <span className="block text-[13.5px] text-muted">{l.contractorOrgId ? orgName.get(l.contractorOrgId) : t("unassigned")}</span>
                </span>
                <span className="w-[76px] flex-none sm:w-[140px]">
                  <ProgressBar verified={s.v} declared={s.r} planned={dated ? s.pl : null} />
                  {dated && <span className="mt-1 block text-xs whitespace-nowrap text-muted">{t("planned", { pct: Math.round(s.pl) })}</span>}
                </span>
                <span className="num w-14 flex-none text-end text-xl font-bold">{Math.round(s.v)}%</span>
              </summary>

              <div className={`${GRID} th border-t border-line`}>
                <span>{t("taskTitle")}</span>
                <span className="hidden lg:block">{t("startDate")}</span><span className="hidden lg:block">{t("endDate")}</span>
                <span className="hidden text-end lg:block">{t("colPlanned")}</span>
                <span className="text-end">{t("colVerified")}</span>
                <span className="hidden text-end lg:block">{t("colDeclared")}</span><span />
              </div>

              {mine.map((task) => {
                const late = !!task.endDate && task.endDate < on && task.verified < 100;
                const planned = plannedPct(task, on);
                const behind = !late && !!task.startDate && planned - task.verified > 20;
                const pd = declared.get(task.id);
                const sub = [task.responsible, task.zone].filter(Boolean).join(" · ");
                const row = (action: React.ReactNode) => (
                  <>
                    <span className="min-w-0">
                      <span className="text-sm">{task.title}</span>
                      {task.isExtra && <span className="tag ms-1.5">{t("extraTag")}</span>}
                      {late ? <span className="pill ms-1.5 bg-crit-soft text-crit">{t("late")}</span>
                        : behind ? <span className="pill ms-1.5 bg-warn-soft text-warn">{t("behind")}</span>
                        : task.priority === "critique" && task.verified < 100 ? <span className="pill ms-1.5 bg-crit-soft text-crit">{t("prio_critique")}</span> : null}
                      {sub && <span className="block truncate text-[13px] text-muted">{sub}</span>}
                      {task.startDate && <span className="num block text-[12.5px] text-muted lg:hidden">{fmtDate(task.startDate, true)} → {fmtDate(task.endDate, true)}</span>}
                      {task.verified < 100 && task.remarks && <span className="mt-0.5 block text-[13px] text-muted">{t("remaining")} : {task.remarks}</span>}
                      {pd && <span className="num mt-0.5 block text-[13px] font-semibold text-brand lg:hidden">{t("colDeclared")} {pct(pd.pct)}</span>}
                    </span>
                    <span className="num hidden text-[13px] lg:block">{fmtDate(task.startDate, true)}</span>
                    <span className="num hidden text-[13px] lg:block">{fmtDate(task.endDate, true)}</span>
                    <span className="num hidden text-end lg:block">{task.startDate ? pct(planned) : "—"}</span>
                    <b className="num text-end">{pct(task.verified)}</b>
                    <span className="num hidden text-end lg:block">{pd ? <span className="text-brand">{pct(pd.pct)}</span> : "—"}</span>
                    <span className="text-end">{action}</span>
                  </>
                );
                const cls = `border-t border-line px-2.5 py-2 ${late ? "shadow-[inset_3px_0_0_var(--color-crit)]" : ""}`;
                if (!editable && !canDeclare) return <div key={task.id} className={`${GRID} ${cls}`}>{row(null)}</div>;
                return (
                  <details key={task.id} className="group/task border-t border-line">
                    <summary className={`${GRID} cursor-pointer px-2.5 py-2 hover:bg-sunk/40 group-open/task:bg-sunk/60 ${late ? "shadow-[inset_3px_0_0_var(--color-crit)]" : ""}`}>
                      {row(<span className={`btn btn-sm ${editable ? "!border-transparent !bg-transparent" : ""}`}>{editable ? t("constat") : t("declare")}</span>)}
                    </summary>
                    <div className="space-y-3 bg-sunk/60 px-3.5 pt-2 pb-4">
                      {editable ? (
                        <form action={recordConstat} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                          <input type="hidden" name="taskId" value={task.id} />
                          <div><label className="label">{t("status")}</label><textarea className="field text-sm" rows={2} name="statusNote" defaultValue={task.statusNote ?? ""} placeholder={t("statusPlaceholder")} /></div>
                          <div><label className="label">{t("remaining")}</label><textarea className="field text-sm" rows={2} name="remarks" defaultValue={task.remarks ?? ""} placeholder={t("remarksPlaceholder")} /></div>
                          <div>
                            <label className="label" htmlFor={`v_${task.id}`}>{t("verified")}</label>
                            <div className="flex items-center gap-2">
                              <input className="field num !w-20 text-end text-lg font-semibold" id={`v_${task.id}`} type="number" inputMode="numeric" name="verified" min="0" max="100" step="1" defaultValue={task.verified} />
                              <span className="text-muted">%</span>
                              <button className="btn btn-primary flex-1">{t("record")}</button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <form action={declareProgress} className="grid gap-2 sm:grid-cols-[1fr_auto]">
                          <input type="hidden" name="taskId" value={task.id} />
                          <div><label className="label">{t("declareNote")}</label><textarea className="field text-sm" rows={2} name="note" defaultValue={pd?.note ?? ""} placeholder={t("declareNotePlaceholder")} /></div>
                          <div>
                            <label className="label" htmlFor={`d_${task.id}`}>{t("declareLabel")}</label>
                            <div className="flex items-center gap-2">
                              <input className="field num !w-20 text-end text-lg font-semibold" id={`d_${task.id}`} type="number" inputMode="numeric" name="pct" min="0" max="100" step="1" defaultValue={pd?.pct ?? task.verified} />
                              <span className="text-muted">%</span>
                              <button className="btn btn-primary flex-1">{t("declare")}</button>
                            </div>
                          </div>
                          <p className="text-[13px] text-muted sm:col-span-2">{pd ? t("declarePending") : t("declareHint")}</p>
                        </form>
                      )}
                      {editable && (
                        <details>
                          <summary className="cursor-pointer py-1 text-[13px] font-semibold text-muted hover:text-ink">{t("editTask")}</summary>
                          <form action={saveTask} className="mt-2 space-y-3">
                            <input type="hidden" name="taskId" value={task.id} /><input type="hidden" name="lotId" value={l.id} />
                            <TaskFields task={task} />
                            <div className="flex justify-between gap-2">
                              <ConfirmButton formAction={deleteTask} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                              <button className="btn btn-sm btn-primary">{tc("save")}</button>
                            </div>
                          </form>
                        </details>
                      )}
                    </div>
                  </details>
                );
              })}
              {!mine.length && <div className="border-t border-line px-2.5 py-2 text-sm text-muted">{t("noTasks")}</div>}

              {editable && (
                <div className="flex flex-wrap gap-x-5 border-t border-line px-2.5 py-1.5">
                  <details className="min-w-0 flex-1">
                    <summary className="btn btn-sm cursor-pointer !border-transparent !bg-transparent">+ {t("addTaskShort")}</summary>
                    <form action={saveTask} className="space-y-3 px-1 py-2"><input type="hidden" name="lotId" value={l.id} /><TaskFields /><button className="btn btn-sm btn-primary">{t("addTask")}</button></form>
                  </details>
                  <details className="min-w-0 flex-1 text-end">
                    <summary className="btn btn-sm cursor-pointer !border-transparent !bg-transparent">{t("editLot")}</summary>
                    <form action={saveLot} className="space-y-3 px-1 py-2 text-start">
                      <input type="hidden" name="projectId" value={id} /><input type="hidden" name="lotId" value={l.id} />
                      <LotFields lot={l} />
                      <button className="btn btn-sm btn-primary">{tc("save")}</button>
                    </form>
                  </details>
                </div>
              )}
            </details>
          </section>
        );
      })}

      {editable && (
        <details className="card">
          <summary className="cursor-pointer px-3.5 py-3 text-sm font-semibold text-brand">+ {t("addLot")}</summary>
          <form action={saveLot} className="space-y-3 px-3.5 pb-4"><input type="hidden" name="projectId" value={id} /><LotFields /><button className="btn btn-sm btn-primary">{t("addLot")}</button></form>
        </details>
      )}
    </div>
  );
}
