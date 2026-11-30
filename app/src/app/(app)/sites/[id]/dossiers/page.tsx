import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { addStep, deleteStep, saveStep } from "@/app/actions";
import { db } from "@/db";
import { STEP_STATUS, dossierSteps, dossiers, organizations } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditDossier, canSeeDossier } from "@/lib/policy";
import { today } from "@/lib/progress";
import { STEP_DOT, STEP_TONE, dossierSummary, fmtDate } from "@/components/ui";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const [t, ts, tc] = await Promise.all([getTranslations("dossier"), getTranslations("stepStatus"), getTranslations("common")]);
  const [ds, steps, orgs] = await Promise.all([
    db.select().from(dossiers).where(eq(dossiers.projectId, id)),
    db.select().from(dossierSteps).where(eq(dossierSteps.projectId, id)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const on = today();
  const visible = ds.filter((d) => canSeeDossier(user, loaded.ctx, d)).sort((a, b) => a.sort - b.sort);
  if (!visible.length) return <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{t("none")}</div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
      {visible.map((d) => {
        const mine = steps.filter((s) => s.dossierId === d.id).sort((a, b) => a.sort - b.sort);
        const sum = dossierSummary(mine, on);
        const editable = canEditDossier(user, loaded.ctx, d);
        return (
          <section key={d.id} id={d.id} className="card scroll-mt-20">
            <header className="border-b border-line p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-bold">{d.title}</h2>
                <span className={`pill ${STEP_TONE[sum.state]}`}>{ts(sum.state)}</span>
              </div>
              <div className="mt-1 text-[13px] text-muted">
                <span className="num">{t("stepsDone", { done: sum.done, total: sum.total })}</span>
                {d.type !== "autorisation" && <> · {t("company")} : {d.concernedOrgId ? orgName.get(d.concernedOrgId) : t("companyUnset")}</>}
              </div>
            </header>
            <ol>
              {mine.map((s, i) => {
                const overdue = s.status !== "fait" && !!s.dueDate && s.dueDate < on;
                const head = (
                  <>
                    <span className={`mt-1.5 size-2.5 flex-none rounded-full ${STEP_DOT[s.status]}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-semibold ${s.status === "fait" ? "text-muted" : ""}`}><span className="num text-muted">{i + 1}.</span> {s.title}</span>
                      <span className="num block text-[13px] text-muted">
                        {s.status === "fait" ? t("doneOn", { date: fmtDate(s.doneDate) }) : ts(s.status)}
                        {s.status !== "fait" && s.dueDate && <span className={overdue ? "font-semibold text-crit" : ""}> · {t("dueOn", { date: fmtDate(s.dueDate) })}</span>}
                      </span>
                      {s.note && <span className="mt-0.5 block text-[13px] whitespace-pre-line">{s.note}</span>}
                    </span>
                  </>
                );
                if (!editable) return <li key={s.id} className="flex gap-3 border-b border-line px-4 py-3 last:border-0">{head}</li>;
                return (
                  <li key={s.id} className="border-b border-line last:border-0">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none gap-3 px-4 py-3 hover:bg-sunk/60 [&::-webkit-details-marker]:hidden">
                        {head}
                        <span className="text-muted transition group-open:rotate-180" aria-hidden>▾</span>
                      </summary>
                      <form action={saveStep} className="space-y-3 bg-sunk/50 px-4 py-3">
                        <input type="hidden" name="stepId" value={s.id} />
                        <div><label className="label">{t("stepTitle")}</label><input className="field" name="title" defaultValue={s.title} required /></div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <div className="col-span-2 sm:col-span-1">
                            <label className="label">{t("status")}</label>
                            <select className="field" name="status" defaultValue={s.status}>{STEP_STATUS.map((x) => <option key={x} value={x}>{ts(x)}</option>)}</select>
                          </div>
                          <div><label className="label">{t("doneDate")}</label><input className="field" type="date" name="doneDate" defaultValue={s.doneDate ?? ""} /></div>
                          <div><label className="label">{t("dueDate")}</label><input className="field" type="date" name="dueDate" defaultValue={s.dueDate ?? ""} /></div>
                        </div>
                        <div><label className="label">{t("note")}</label><textarea className="field min-h-16" name="note" defaultValue={s.note ?? ""} placeholder={t("notePlaceholder")} /></div>
                        <div className="flex justify-between gap-2">
                          <button formAction={deleteStep} className="btn btn-sm text-crit">{tc("delete")}</button>
                          <button className="btn btn-sm btn-primary">{tc("save")}</button>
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
                <button className="btn btn-sm">+ {t("addStep")}</button>
              </form>
            )}
          </section>
        );
      })}
    </div>
  );
}
