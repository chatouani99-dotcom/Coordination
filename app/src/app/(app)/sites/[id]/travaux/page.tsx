import { notFound } from "next/navigation";
import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { declareProgress, deleteTask, recordConstat, saveLot, saveTask } from "@/app/actions";
import { db } from "@/db";
import { PRIORITIES, lots, organizations, progressUpdates, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canDeclareProgress, canEditWorks } from "@/lib/policy";
import { lotStats, plannedPct, today } from "@/lib/progress";
import { ProgressBar, fmtDate, pct } from "@/components/ui";
import { ConfirmButton } from "@/components/client";
import { Icon } from "@/components/icons";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  const { erreur } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const editable = canEditWorks(user, loaded.ctx);
  const dated = !!loaded.project.startDate;
  const [t, tc] = await Promise.all([getTranslations("works"), getTranslations("common")]);
  const [ls, tk, orgs, pending] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(asc(tasks.sort)),
    db.select().from(organizations).where(inArray(organizations.type, ["entreprise", "bet"])).orderBy(asc(organizations.name)),
    db.select().from(progressUpdates).where(and(eq(progressUpdates.projectId, id), eq(progressUpdates.status, "soumis"))),
  ]);
  // Déclarations d'entreprise en attente de validation, par tâche.
  const declared = new Map(pending.map((u) => [u.taskId, u]));
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const on = today();

  const OrgSelect = ({ name, type, value }: { name: string; type: "entreprise" | "bet"; value: string | null }) => (
    <select className="field" name={name} defaultValue={value ?? ""}>
      <option value="">{t("unassigned")}</option>
      {orgs.filter((o) => o.type === type).map((o) => <option key={o.id} value={o.id}>{o.name}{o.trade ? ` — ${o.trade}` : ""}</option>)}
    </select>
  );
  const TaskFields = ({ task }: { task?: (typeof tk)[number] }) => (
    <>
      <div><label className="label">{t("taskTitle")}</label><input className="field" name="title" defaultValue={task?.title} required minLength={2} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">{t("startDate")}</label><input className="field" type="date" name="startDate" defaultValue={task?.startDate ?? ""} /></div>
        <div><label className="label">{t("endDate")}</label><input className="field" type="date" name="endDate" defaultValue={task?.endDate ?? ""} /></div>
        <div><label className="label">{t("responsible")}</label><input className="field" name="responsible" defaultValue={task?.responsible ?? ""} placeholder={t("responsiblePlaceholder")} /></div>
        <div><label className="label">{t("priority")}</label>
          <select className="field" name="priority" defaultValue={task?.priority ?? "normale"}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}</select></div>
        <div><label className="label">{t("zone")}</label><input className="field" name="zone" defaultValue={task?.zone ?? ""} /></div>
        <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={task?.weight ?? 1} required /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isExtra" defaultChecked={task ? task.isExtra : true} /> {t("isExtra")}</label>
    </>
  );
  const LotFields = ({ lot }: { lot?: (typeof ls)[number] }) => (
    <>
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <div><label className="label">{t("lotCode")}</label><input className="field" name="code" defaultValue={lot?.code ?? ""} /></div>
        <div><label className="label">{t("lotName")}</label><input className="field" name="name" defaultValue={lot?.name} required minLength={2} /></div>
      </div>
      <div><label className="label">{t("contractor")}</label><OrgSelect name="contractorOrgId" type="entreprise" value={lot?.contractorOrgId ?? null} /></div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div><label className="label">{t("bet")}</label><OrgSelect name="betOrgId" type="bet" value={lot?.betOrgId ?? null} /></div>
        <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={lot?.weight ?? 1} required /></div>
      </div>
    </>
  );

  return (
    <div className="space-y-3">
      {editable && pending.length > 0 && (
        <Link href={`/sites/${id}/validations`} className="card flex items-center gap-3 border-brand px-4 py-3 text-sm font-semibold text-brand">
          <span className="min-w-0 flex-1">{t("pendingBanner", { n: pending.length })}</span><Icon name="chevron" className="size-4" />
        </Link>
      )}
      {erreur === "dates" && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("badDates")}</p>}
      {ls.map((l) => {
        const mine = tk.filter((x) => x.lotId === l.id);
        const canDeclare = canDeclareProgress(user, loaded.ctx, l);
        const s = lotStats(mine, on);
        return (
          <section key={l.id} id={l.id} className="card scroll-mt-20 overflow-hidden">
            <details className="group/lot">
              <summary className="flex cursor-pointer items-center gap-3 p-4 active:bg-sunk">
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[15px]">{l.name}</b>
                  <span className="block truncate text-[13px] text-muted">{l.contractorOrgId ? orgName.get(l.contractorOrgId) : t("unassigned")} · {t("nTasks", { n: mine.length })}</span>
                  <span className="mt-2 block"><ProgressBar verified={s.verified} planned={dated ? s.planned : null} /></span>
                </span>
                <b className="num w-14 flex-none text-end text-xl">{pct(s.verified)}</b>
                <Icon name="chevron" className="size-4 text-muted transition group-open/lot:rotate-90" />
              </summary>
              <ul className="border-t border-line">
                {mine.map((task) => {
                  const late = !!task.endDate && task.endDate < on && task.verified < 100;
                  const done = task.verified >= 100;
                  const sub = [task.responsible, task.zone, task.startDate ? `${fmtDate(task.startDate, true)} → ${fmtDate(task.endDate, true)}` : null].filter(Boolean).join(" · ");
                  const head = (
                    <>
                      <span className={`mt-1.5 size-2.5 flex-none rounded-full ${done ? "bg-ok" : late || task.priority === "critique" ? "bg-crit" : task.priority === "haute" ? "bg-warn" : task.verified > 0 ? "bg-info" : "bg-line"}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-medium ${done ? "text-muted" : ""}`}>
                          {task.title}
                          {task.isExtra && <span className="pill ms-1.5 bg-info-soft text-info">{t("extraTag")}</span>}
                          {late && <span className="pill ms-1.5 bg-crit-soft text-crit">{t("late")}</span>}
                        </span>
                        {sub && <span className="num block truncate text-[13px] text-muted">{sub}</span>}
                        {!done && task.remarks && <span className="mt-0.5 block truncate text-[13px] text-muted">{task.remarks}</span>}
                        {declared.has(task.id) && <span className="num mt-0.5 block text-[13px] font-semibold text-brand">{t("colDeclared")} {pct(declared.get(task.id)!.pct)}</span>}
                      </span>
                      <b className={`num w-12 flex-none text-end text-[15px] ${done ? "text-ok" : ""}`}>{pct(task.verified)}</b>
                    </>
                  );
                  const pd = declared.get(task.id);
                  if (!editable && canDeclare) {
                    // L'entreprise du lot déclare son avancement ; il ne compte qu'après validation.
                    return (
                      <li key={task.id} className="border-b border-line last:border-0">
                        <details className="group/task">
                          <summary className="flex cursor-pointer gap-3 px-4 py-3 active:bg-sunk group-open/task:bg-sunk/60">{head}</summary>
                          <form action={declareProgress} className="space-y-2 bg-sunk/60 px-4 pb-4">
                            <input type="hidden" name="taskId" value={task.id} />
                            <div className="flex items-center gap-2">
                              <label className="label !mb-0 flex-1" htmlFor={`d_${task.id}`}>{t("declareLabel")}</label>
                              <input className="field num !w-20 text-end text-lg font-bold" id={`d_${task.id}`} type="number" inputMode="numeric" name="pct" min="0" max="100" step="1" defaultValue={pd?.pct ?? task.verified} />
                              <span className="text-muted">%</span>
                            </div>
                            <textarea className="field text-sm" rows={2} name="note" defaultValue={pd?.note ?? ""} placeholder={t("declareNotePlaceholder")} aria-label={t("declareNote")} />
                            <button className="btn btn-primary w-full">{t("declare")}</button>
                            <p className="text-[13px] text-muted">{pd ? t("declarePending") : t("declareHint")}</p>
                          </form>
                        </details>
                      </li>
                    );
                  }
                  if (!editable) {
                    return (
                      <li key={task.id} className="border-b border-line px-4 py-3 last:border-0">
                        <div className="flex gap-3">{head}</div>
                        {task.statusNote && <p className="ms-5.5 mt-1 text-[13px]"><span className="text-muted">{t("status")} :</span> {task.statusNote}</p>}
                      </li>
                    );
                  }
                  return (
                    <li key={task.id} className="border-b border-line last:border-0">
                      <details className="group/task">
                        <summary className="flex cursor-pointer gap-3 px-4 py-3 active:bg-sunk group-open/task:bg-sunk/60">{head}</summary>
                        <div className="space-y-3 bg-sunk/60 px-4 pb-4">
                          {/* Constat : le geste de tous les jours, en premier. */}
                          <form action={recordConstat} className="space-y-2">
                            <input type="hidden" name="taskId" value={task.id} />
                            <div className="flex items-center gap-2">
                              <label className="label !mb-0 flex-1" htmlFor={`v_${task.id}`}>{t("verified")}{dated && task.startDate ? ` · ${t("planned", { pct: Math.round(plannedPct(task, on)) })}` : ""}</label>
                              <input className="field num !w-20 text-end text-lg font-bold" id={`v_${task.id}`} type="number" inputMode="numeric" name="verified" min="0" max="100" step="1" defaultValue={task.verified} />
                              <span className="text-muted">%</span>
                            </div>
                            <textarea className="field text-sm" rows={2} name="statusNote" defaultValue={task.statusNote ?? ""} placeholder={t("statusPlaceholder")} aria-label={t("status")} />
                            <textarea className="field text-sm" rows={2} name="remarks" defaultValue={task.remarks ?? ""} placeholder={t("remarksPlaceholder")} aria-label={t("remaining")} />
                            <button className="btn btn-primary w-full">{t("record")}</button>
                          </form>
                          <details>
                            <summary className="cursor-pointer py-1 text-[13px] font-semibold text-muted">{t("editTask")}</summary>
                            <form action={saveTask} className="mt-2 space-y-3">
                              <input type="hidden" name="taskId" value={task.id} /><input type="hidden" name="lotId" value={l.id} />
                              <TaskFields task={task} />
                              <div className="flex justify-between gap-2">
                                <ConfirmButton formAction={deleteTask} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                                <button className="btn btn-sm btn-primary">{tc("save")}</button>
                              </div>
                            </form>
                          </details>
                        </div>
                      </details>
                    </li>
                  );
                })}
                {!mine.length && <li className="px-4 py-3 text-sm text-muted">{t("noTasks")}</li>}
              </ul>
              {editable && (
                <div className="divide-y divide-line border-t border-line">
                  <details>
                    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand">+ {t("addTask")}</summary>
                    <form action={saveTask} className="space-y-3 px-4 pb-4"><input type="hidden" name="lotId" value={l.id} /><TaskFields /><button className="btn btn-primary w-full">{t("addTask")}</button></form>
                  </details>
                  <details>
                    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-muted">{t("editLot")}</summary>
                    <form action={saveLot} className="space-y-3 px-4 pb-4">
                      <input type="hidden" name="projectId" value={id} /><input type="hidden" name="lotId" value={l.id} />
                      <LotFields lot={l} />
                      <button className="btn btn-primary w-full">{tc("save")}</button>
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
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("addLot")}</summary>
          <form action={saveLot} className="space-y-3 px-4 pb-4"><input type="hidden" name="projectId" value={id} /><LotFields /><button className="btn btn-primary w-full">{t("addLot")}</button></form>
        </details>
      )}
    </div>
  );
}
