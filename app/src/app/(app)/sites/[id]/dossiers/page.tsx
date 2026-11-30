import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { addStep, deleteDossier, deleteStep, saveDossier, saveStep } from "@/app/actions";
import { db } from "@/db";
import { STEP_STATUS, dossierSteps, dossiers, organizations } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditDossier, canSeeDossier, isStaff } from "@/lib/policy";
import { today } from "@/lib/progress";
import { STEP_DOT, STEP_TONE, dossierSummary, fmtDate } from "@/components/ui";
import { ConfirmButton } from "@/components/client";
import { Icon } from "@/components/icons";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const [t, ts, tc] = await Promise.all([getTranslations("dossier"), getTranslations("stepStatus"), getTranslations("common")]);
  const [ds, steps, orgs] = await Promise.all([
    db.select().from(dossiers).where(eq(dossiers.projectId, id)),
    db.select().from(dossierSteps).where(eq(dossierSteps.projectId, id)),
    db.select({ id: organizations.id, name: organizations.name, type: organizations.type }).from(organizations),
  ]);
  const staff = isStaff(user, loaded.ctx);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const contractors = orgs.filter((o) => o.type === "entreprise").sort((a, b) => a.name.localeCompare(b.name));
  const on = today();
  const visible = ds.filter((d) => canSeeDossier(user, loaded.ctx, d)).sort((a, b) => a.sort - b.sort);
  if (!visible.length && !staff) return <div className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">{t("none")}</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {visible.map((d) => {
        const mine = steps.filter((s) => s.dossierId === d.id).sort((a, b) => a.sort - b.sort);
        const sum = dossierSummary(mine, on);
        const editable = canEditDossier(user, loaded.ctx, d);
        return (
          <section key={d.id} id={d.id} className="card scroll-mt-20 overflow-hidden">
            {/* Fermé : l'essentiel en trois lignes. Ouvert : les étapes. */}
            <details className="group/d">
              <summary className="flex cursor-pointer items-center gap-3 p-4 active:bg-sunk">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate text-[15px]">{d.title}</b>
                    <span className={`pill ${STEP_TONE[sum.state]}`}>{ts(sum.state)}</span>
                  </span>
                  <span className="my-2 flex gap-1">{mine.map((x) => <span key={x.id} className={`h-1.5 flex-1 rounded-full ${STEP_DOT[x.status]}`} />)}</span>
                  <span className={`block truncate text-[13px] ${sum.blocked || sum.overdue ? "font-semibold text-crit" : "text-muted"}`}>
                    <span className="num">{sum.done}/{sum.total}</span> · {sum.state === "fait" ? t("allDone") : sum.current?.title ?? t("noSteps")}
                  </span>
                </span>
                <Icon name="chevron" className="size-4 text-muted transition group-open/d:rotate-90" />
              </summary>
              <div className="border-t border-line">
                {(d.concernedOrgId || d.shared || d.notes) && (
                  <div className="border-b border-line px-4 py-3 text-[13px] text-muted">
                    {d.concernedOrgId && <div>{t("company")} : <b className="text-ink">{orgName.get(d.concernedOrgId)}</b></div>}
                    {d.shared && <div>{t("sharedTag")}</div>}
                    {d.notes && <p className="mt-1.5 rounded-lg bg-warn-soft px-2.5 py-1.5 whitespace-pre-line text-ink">{d.notes}</p>}
                  </div>
                )}
                <ol>
                  {mine.map((s, i) => {
                    const overdue = s.status !== "fait" && !!s.dueDate && s.dueDate < on;
                    const head = (
                      <>
                        <span className={`mt-1.5 size-2.5 flex-none rounded-full ${STEP_DOT[s.status]}`} />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm font-medium ${s.status === "fait" ? "text-muted" : ""}`}><span className="num text-muted">{i + 1}.</span> {s.title}</span>
                          <span className="num block text-[13px] text-muted">
                            {s.status === "fait" && s.doneDate ? t("doneOn", { date: fmtDate(s.doneDate) }) : ts(s.status)}
                            {s.status !== "fait" && s.dueDate && <span className={overdue ? "font-semibold text-crit" : ""}> · {t("dueOn", { date: fmtDate(s.dueDate) })}</span>}
                          </span>
                          {s.deliverable && <span className="block text-[13px] text-muted">{s.deliverable}</span>}
                          {s.note && <span className="mt-0.5 block text-[13px] whitespace-pre-line">{s.note}</span>}
                        </span>
                      </>
                    );
                    if (!editable) return <li key={s.id} className="flex gap-3 border-b border-line px-4 py-3 last:border-0">{head}</li>;
                    return (
                      <li key={s.id} className="border-b border-line last:border-0">
                        <details className="group/s">
                          <summary className="flex cursor-pointer gap-3 px-4 py-3 active:bg-sunk group-open/s:bg-sunk/60">{head}</summary>
                          <form action={saveStep} className="space-y-3 bg-sunk/60 px-4 pb-4">
                            <input type="hidden" name="stepId" value={s.id} />
                            {/* Changer l'état : un seul geste. */}
                            <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface p-1">
                              {STEP_STATUS.map((x) => (
                                <label key={x} className="cursor-pointer">
                                  <input type="radio" name="status" value={x} defaultChecked={s.status === x} className="peer sr-only" />
                                  <span className="block rounded-lg px-1 py-2 text-center text-[13px] font-semibold text-muted peer-checked:bg-ink peer-checked:text-white">{ts(x)}</span>
                                </label>
                              ))}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div><label className="label">{t("doneDate")}</label><input className="field" type="date" name="doneDate" defaultValue={s.doneDate ?? ""} /></div>
                              <div><label className="label">{t("dueDate")}</label><input className="field" type="date" name="dueDate" defaultValue={s.dueDate ?? ""} /></div>
                            </div>
                            <textarea className="field text-sm" rows={2} name="note" defaultValue={s.note ?? ""} placeholder={t("notePlaceholder")} aria-label={t("note")} />
                            <details>
                              <summary className="cursor-pointer text-[13px] font-semibold text-muted">{t("renameStep")}</summary>
                              <div className="mt-2 space-y-2">
                                <input className="field" name="title" defaultValue={s.title} required aria-label={t("stepTitle")} />
                                <input className="field" name="deliverable" defaultValue={s.deliverable ?? ""} placeholder={t("deliverablePlaceholder")} aria-label={t("deliverable")} />
                              </div>
                            </details>
                            <div className="flex justify-between gap-2">
                              <ConfirmButton formAction={deleteStep} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                              <button className="btn btn-primary min-w-32">{tc("save")}</button>
                            </div>
                          </form>
                        </details>
                      </li>
                    );
                  })}
                </ol>
                {editable && (
                  <form action={addStep} className="flex gap-2 border-t border-line p-3">
                    <input type="hidden" name="dossierId" value={d.id} />
                    <input className="field" name="title" placeholder={t("addStepPlaceholder")} required minLength={2} />
                    <button className="btn">+ {t("addStep")}</button>
                  </form>
                )}
                {staff && (
                  <details className="border-t border-line">
                    <summary className="cursor-pointer px-4 py-3 text-[13px] font-semibold text-muted">{t("editDossier")}</summary>
                    <form action={saveDossier} className="space-y-2 px-4 pb-4">
                      <input type="hidden" name="projectId" value={id} /><input type="hidden" name="dossierId" value={d.id} />
                      <input className="field" name="title" defaultValue={d.title} required aria-label={t("dossierTitle")} />
                      <select className="field" name="concernedOrgId" defaultValue={d.concernedOrgId ?? ""} aria-label={t("company")}><option value="">{t("noCompany")}</option>{contractors.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                      <textarea className="field text-sm" rows={2} name="notes" defaultValue={d.notes ?? ""} placeholder={t("note")} />
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" defaultChecked={d.shared} /> {t("shared")}</label>
                      <div className="flex justify-between gap-2">
                        <ConfirmButton formAction={deleteDossier} message={t("confirmDeleteDossier")}>{t("deleteDossier")}</ConfirmButton>
                        <button className="btn btn-sm btn-primary">{tc("save")}</button>
                      </div>
                    </form>
                  </details>
                )}
              </div>
            </details>
          </section>
        );
      })}
      {staff && (
        <details className="card">
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("newDossier")}</summary>
          <form action={saveDossier} className="space-y-2 px-4 pb-4">
            <p className="text-[13px] text-muted">{t("newDossierHint")}</p>
            <input type="hidden" name="projectId" value={id} />
            <input className="field" name="title" placeholder={t("newDossierPlaceholder")} required minLength={2} />
            <select className="field" name="concernedOrgId" defaultValue=""><option value="">{t("noCompany")}</option>{contractors.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" /> {t("shared")}</label>
            <button className="btn btn-primary w-full">{t("createDossier")}</button>
          </form>
        </details>
      )}
    </div>
  );
}
