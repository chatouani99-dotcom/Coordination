import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { deleteTask, recordConstat, saveLot, saveTask } from "@/app/actions";
import { db } from "@/db";
import { PRIORITIES, lots, organizations, tasks } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditWorks } from "@/lib/policy";
import { lotStats, plannedPct, today } from "@/lib/progress";
import { ProgressBar, fmtDate, pct } from "@/components/ui";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  const { erreur } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const editable = canEditWorks(user, loaded.ctx);
  const [t, tc] = await Promise.all([getTranslations("works"), getTranslations("common")]);
  const [ls, tk, orgs] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(asc(tasks.sort)),
    db.select().from(organizations).where(inArray(organizations.type, ["entreprise", "bet"])).orderBy(asc(organizations.name)),
  ]);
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><label className="label">{t("startDate")}</label><input className="field" type="date" name="startDate" defaultValue={task?.startDate ?? ""} /></div>
        <div><label className="label">{t("endDate")}</label><input className="field" type="date" name="endDate" defaultValue={task?.endDate ?? ""} /></div>
        <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={task?.weight ?? 1} required /></div>
        <div><label className="label">{t("zone")}</label><input className="field" name="zone" defaultValue={task?.zone ?? ""} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">{t("responsible")}</label><input className="field" name="responsible" defaultValue={task?.responsible ?? ""} placeholder={t("responsiblePlaceholder")} /></div>
        <div><label className="label">{t("priority")}</label>
          <select className="field" name="priority" defaultValue={task?.priority ?? "normale"}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}</select></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isExtra" defaultChecked={task ? task.isExtra : true} /> {t("isExtra")}</label>
    </>
  );

  return (
    <div className="space-y-3">
      {erreur === "dates" && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("badDates")}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><i className="h-2 w-5 rounded-sm bg-brand" />{t("legendVerified")}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-0.5 bg-ink" />{t("legendPlanned")}</span>
      </div>
      {ls.map((l) => {
        const mine = tk.filter((x) => x.lotId === l.id);
        const s = lotStats(mine, on);
        return (
          <section key={l.id} className="card overflow-hidden">
            <details open={ls.length <= 4}>
              <summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-sunk/50 [&::-webkit-details-marker]:hidden">
                <span className="num rounded bg-sunk px-1.5 py-0.5 text-xs text-muted">{l.code ?? "LOT"}</span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px]">{l.name}</b>
                  <span className="block text-[13px] text-muted">{l.contractorOrgId ? orgName.get(l.contractorOrgId) : t("unassigned")}</span>
                </span>
                <span className="w-14 flex-none sm:w-36"><ProgressBar verified={s.verified} planned={s.planned} /></span>
                <b className="num w-14 flex-none text-end text-lg">{pct(s.verified)}</b>
              </summary>
              <ul className="border-t border-line">
                {mine.map((task) => {
                  const late = !!task.endDate && task.endDate < on && task.verified < 100;
                  const planned = plannedPct(task, on);
                  return (
                    <li key={task.id} className={`border-b border-line px-4 py-3 last:border-0 ${late ? "border-s-[3px] border-s-crit" : ""}`}>
                      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                        <div className="min-w-48 flex-1">
                          <div className="text-sm font-medium">
                            {task.title}
                            {task.isExtra && <span className="pill ms-2 bg-info-soft text-info">{t("extraTag")}</span>}
                            {late && <span className="pill ms-2 bg-crit-soft text-crit">{t("late")}</span>}
                            {task.priority !== "normale" && task.verified < 100 && <span className={`pill ms-2 ${task.priority === "critique" ? "bg-crit-soft text-crit" : "bg-warn-soft text-warn"}`}>{t(`prio_${task.priority}`)}</span>}
                          </div>
                          <div className="num text-[13px] text-muted">
                            {[task.zone, task.responsible, task.startDate ? `${fmtDate(task.startDate, true)} → ${fmtDate(task.endDate, true)}` : null,
                              task.startDate ? t("planned", { pct: Math.round(planned) }) : null].filter(Boolean).join(" · ")}
                          </div>
                          {!editable && task.statusNote && <div className="mt-0.5 text-[13px]"><span className="text-muted">{t("status")} :</span> {task.statusNote}</div>}
                          {!editable && task.remarks && <div className="mt-0.5 text-[13px]"><span className="text-muted">{t("remaining")} :</span> {task.remarks}</div>}
                        </div>
                        {editable ? (
                          <form action={recordConstat} className="grid w-full gap-2 sm:grid-cols-[1fr_1fr_auto]">
                            <input type="hidden" name="taskId" value={task.id} />
                            <textarea className="field min-h-10 !py-1.5 text-sm" rows={1} name="statusNote" defaultValue={task.statusNote ?? ""} placeholder={t("statusPlaceholder")} aria-label={t("status")} />
                            <textarea className="field min-h-10 !py-1.5 text-sm" rows={1} name="remarks" defaultValue={task.remarks ?? ""} placeholder={t("remarksPlaceholder")} aria-label={t("remaining")} />
                            <div className="flex items-start gap-2">
                              <input className="field num w-[4.5rem] !py-1.5 text-end font-semibold" type="number" name="verified" min="0" max="100" step="5" defaultValue={task.verified} aria-label={t("verified")} />
                              <span className="pt-1.5 text-sm text-muted">%</span>
                              <button className="btn btn-sm btn-primary">{t("record")}</button>
                            </div>
                          </form>
                        ) : <b className="num text-base">{pct(task.verified)}</b>}
                      </div>
                      {editable && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{t("editTask")}</summary>
                          <form action={saveTask} className="mt-2 space-y-3 rounded-lg bg-sunk/60 p-3">
                            <input type="hidden" name="taskId" value={task.id} /><input type="hidden" name="lotId" value={l.id} />
                            <TaskFields task={task} />
                            <div className="flex justify-between gap-2">
                              <button formAction={deleteTask} className="btn btn-sm text-crit">{tc("delete")}</button>
                              <button className="btn btn-sm btn-primary">{tc("save")}</button>
                            </div>
                          </form>
                        </details>
                      )}
                    </li>
                  );
                })}
                {!mine.length && <li className="px-4 py-3 text-sm text-muted">{t("noTasks")}</li>}
              </ul>
              {editable && (
                <div className="flex flex-wrap gap-x-5 border-t border-line bg-sunk/40 px-4 py-2">
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer py-1 text-[13px] font-semibold text-brand">+ {t("addTask")}</summary>
                    <form action={saveTask} className="space-y-3 py-2">
                      <input type="hidden" name="lotId" value={l.id} />
                      <TaskFields />
                      <button className="btn btn-sm btn-primary">{t("addTask")}</button>
                    </form>
                  </details>
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer py-1 text-[13px] font-semibold text-muted hover:text-ink">{t("editLot")}</summary>
                    <form action={saveLot} className="space-y-3 py-2">
                      <input type="hidden" name="projectId" value={id} /><input type="hidden" name="lotId" value={l.id} />
                      <div className="grid grid-cols-3 gap-3">
                        <div><label className="label">{t("lotCode")}</label><input className="field" name="code" defaultValue={l.code ?? ""} /></div>
                        <div className="col-span-2"><label className="label">{t("lotName")}</label><input className="field" name="name" defaultValue={l.name} required /></div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div><label className="label">{t("contractor")}</label><OrgSelect name="contractorOrgId" type="entreprise" value={l.contractorOrgId} /></div>
                        <div><label className="label">{t("bet")}</label><OrgSelect name="betOrgId" type="bet" value={l.betOrgId} /></div>
                        <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={l.weight} required /></div>
                      </div>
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
        <details className="card p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand">+ {t("addLot")}</summary>
          <form action={saveLot} className="mt-3 space-y-3">
            <input type="hidden" name="projectId" value={id} />
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">{t("lotCode")}</label><input className="field" name="code" /></div>
              <div className="col-span-2"><label className="label">{t("lotName")}</label><input className="field" name="name" required minLength={2} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label">{t("contractor")}</label><OrgSelect name="contractorOrgId" type="entreprise" value={null} /></div>
              <div><label className="label">{t("bet")}</label><OrgSelect name="betOrgId" type="bet" value={null} /></div>
              <div><label className="label">{t("weight")}</label><input className="field num" type="number" name="weight" min="0.1" step="0.1" defaultValue={1} required /></div>
            </div>
            <button className="btn btn-sm btn-primary">{t("addLot")}</button>
          </form>
        </details>
      )}
    </div>
  );
}
