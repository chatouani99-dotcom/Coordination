import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { reviewDeclaration } from "@/app/actions";
import { db } from "@/db";
import { lots, organizations, progressUpdates, tasks, users } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canEditWorks } from "@/lib/policy";
import { shortDateTime } from "@/lib/time";
import { pct } from "@/components/ui";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded || !canEditWorks(user, loaded.ctx)) notFound();
  const t = await getTranslations("validation");
  const [ups, tk, ls, orgs, people] = await Promise.all([
    db.select().from(progressUpdates).where(eq(progressUpdates.projectId, id)).orderBy(desc(progressUpdates.submittedAt)).limit(200),
    db.select().from(tasks).where(eq(tasks.projectId, id)), db.select().from(lots).where(eq(lots.projectId, id)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations), db.select({ id: users.id, name: users.fullName }).from(users),
  ]);
  const taskOf = new Map(tk.map((x) => [x.id, x])), lotOf = new Map(ls.map((x) => [x.id, x]));
  const orgName = new Map(orgs.map((o) => [o.id, o.name])), who = new Map(people.map((x) => [x.id, x.name]));
  const where = (taskId: string) => { const l = lotOf.get(taskOf.get(taskId)?.lotId ?? ""); return l ? `${l.name}${l.contractorOrgId ? ` · ${orgName.get(l.contractorOrgId)}` : ""}` : ""; };
  const pend = ups.filter((u) => u.status === "soumis"), done = ups.filter((u) => u.status !== "soumis").slice(0, 30);

  return (
    <>
      <h2 className="mb-3 text-[19px] font-bold">{t("toReview")}</h2>
      {pend.length === 0 && (
        <div className="rounded-[10px] border-[1.5px] border-dashed border-line px-5 py-7 text-center text-muted"><b className="mb-1 block text-base text-ink">{t("emptyTitle")}</b>{t("emptyText")}</div>
      )}
      <div className="space-y-2.5">
        {pend.map((u) => {
          const task = taskOf.get(u.taskId);
          return (
            <form key={u.id} action={reviewDeclaration} className="card flex flex-wrap items-start gap-3 px-3.5 py-3">
              <input type="hidden" name="updateId" value={u.id} />
              <div className="min-w-56 flex-1">
                <b className="block">{task?.title ?? "—"}</b>
                <div className="text-[13px] text-muted">{where(u.taskId)} · <span className="num">{shortDateTime(u.submittedAt)}</span> · {who.get(u.submittedBy)}</div>
                <div className="mt-1.5">{t("current")} <b className="num">{pct(task?.verified ?? 0)}</b> → {t("declared")} <b className="num text-brand">{pct(u.pct)}</b></div>
                {u.note && <div className="mt-1 text-[13px]">« {u.note} »</div>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input className="field num !w-[4.5rem] !py-1 text-end" type="number" name="kept" min="0" max="100" step="1" defaultValue={u.pct} aria-label={t("kept")} title={t("keptHint")} />
                <span className="text-sm text-muted">%</span>
                <button name="decision" value="valider" className="btn btn-sm !border-ok !bg-ok !text-white">{t("approve")}</button>
                <button name="decision" value="refuser" className="btn btn-sm !border-crit text-crit">{t("reject")}</button>
                <input className="field !py-1 text-sm sm:!w-56" name="reviewNote" placeholder={t("notePlaceholder")} aria-label={t("notePlaceholder")} />
              </div>
            </form>
          );
        })}
      </div>

      <h2 className="mt-6 mb-3 text-[19px] font-bold">{t("history")}</h2>
      {done.length === 0 ? <p className="text-muted">{t("noHistory")}</p> : (
        <div className="card overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="text-start">
              <th className="th text-start">{t("colDate")}</th><th className="th text-start">{t("colTask")}</th>
              <th className="th hidden text-end sm:table-cell">{t("colDeclared")}</th><th className="th text-end">{t("colKept")}</th>
              <th className="th text-start">{t("colDecision")}</th><th className="th hidden text-start sm:table-cell">{t("colBy")}</th>
            </tr></thead>
            <tbody>
              {done.map((u) => (
                <tr key={u.id} className="border-t border-line align-top">
                  <td className="num px-2.5 py-2 text-[13px] sm:whitespace-nowrap">{shortDateTime(u.reviewedAt ?? u.submittedAt)}</td>
                  <td className="px-2.5 py-2">{taskOf.get(u.taskId)?.title ?? "—"}<div className="text-[13px] text-muted">{where(u.taskId)}</div>{(u.reviewNote || (u.source === "constat" && u.note)) && <div className="text-[13px] text-muted">{u.reviewNote ?? u.note}</div>}</td>
                  <td className="num hidden px-2.5 py-2 text-end sm:table-cell">{u.source === "constat" ? "—" : pct(u.pct)}</td>
                  <td className="num px-2.5 py-2 text-end">{u.status === "rejete" ? "—" : pct(u.keptPct ?? u.pct)}</td>
                  <td className="px-2.5 py-2">{u.status === "rejete" ? <span className="pill bg-crit-soft text-crit">{t("stRejected")}</span>
                    : u.source === "constat" ? <span className="pill bg-info-soft text-info">{t("stConstat")}</span> : <span className="pill bg-ok-soft text-ok">{t("stApproved")}</span>}</td>
                  <td className="hidden px-2.5 py-2 text-[13px] sm:table-cell">{who.get(u.reviewedBy ?? u.submittedBy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
