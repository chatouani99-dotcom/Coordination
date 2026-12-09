import { notFound } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { deleteLog, saveLog } from "@/app/actions-site";
import { db } from "@/db";
import { dailyLogCompanies, dailyLogs, users } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { projectOrgs } from "@/lib/audience";
import { canEditJournal } from "@/lib/policy";
import { today } from "@/lib/progress";
import { logWhatsapp } from "@/lib/reports";
import { fmtDate } from "@/components/ui";
import { ConfirmButton, CopyButton, PhotoInput } from "@/components/client";
import { Photos, attachmentsFor } from "@/components/photos";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ jour?: string }> }) {
  const { id } = await params;
  const { jour } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const editable = canEditJournal(user, loaded.ctx);
  const [t, tc] = await Promise.all([getTranslations("journal"), getTranslations("common")]);
  const [logs, orgs, people, photos] = await Promise.all([
    db.select().from(dailyLogs).where(eq(dailyLogs.projectId, id)).orderBy(desc(dailyLogs.logDate)).limit(60),
    projectOrgs(id), db.select({ id: users.id, name: users.fullName }).from(users), attachmentsFor(id, "journal"),
  ]);
  const cos = logs.length ? await db.select().from(dailyLogCompanies).where(inArray(dailyLogCompanies.logId, logs.map((l) => l.id))) : [];
  const who = new Map(people.map((p) => [p.id, p.name]));
  const companies = orgs.filter((o) => o.type === "entreprise" || o.type === "bet").sort((a, b) => a.name.localeCompare(b.name));
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(jour ?? "") ? jour! : today();
  const current = logs.find((l) => l.logDate === day);
  const currentCos = new Map(cos.filter((c) => c.logId === current?.id).map((c) => [c.orgId, c]));
  const texts = new Map(await Promise.all(logs.slice(0, 20).map(async (l) => [l.id, await logWhatsapp(l.id)] as const)));

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[24rem_1fr]">
      {editable && (
        <details className="card" open={!!jour}>
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">{current ? "" : "+ "}{current ? t("editVisit") : t("newVisit")}</summary>
          <form action={saveLog} className="space-y-3 px-4 pb-4">
          <input type="hidden" name="projectId" value={id} />
          <div><label className="label" htmlFor="logDate">{t("date")}</label><input className="field" id="logDate" type="date" name="logDate" defaultValue={day} max={today()} required /></div>
          <div>
            <div className="label">{t("companies")}</div>
            {companies.length === 0 && <p className="text-[13px] text-muted">{t("noCompanies")}</p>}
            <div className="space-y-2">
              {companies.map((o) => (
                <div key={o.id} className="rounded-lg border border-line p-2">
                  <div className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate text-sm">{o.name}</b>
                    <input className="field num !w-16 !py-1 text-end" type="number" name={`hc_${o.id}`} min={0} max={999} defaultValue={currentCos.get(o.id)?.headcount ?? ""} placeholder="0" aria-label={t("headcount")} />
                  </div>
                  <input className="field mt-1.5 !py-1.5 text-sm" name={`work_${o.id}`} defaultValue={currentCos.get(o.id)?.work ?? ""} placeholder={t("workPlaceholder")} aria-label={t("work")} />
                </div>
              ))}
            </div>
          </div>
          <div><label className="label">{t("summary")}</label><textarea className="field min-h-20" name="summary" defaultValue={current?.summary ?? ""} /></div>
          <div><label className="label">{t("priorities")}</label><textarea className="field min-h-16" name="priorities" defaultValue={current?.priorities ?? ""} /></div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PhotoInput label={t("photos")} busyLabel={tc("compressing")} />
            <button className="btn btn-primary">{tc("save")}</button>
          </div>
        </form>
        </details>
      )}
      <div className={`space-y-3 ${editable ? "" : "lg:col-span-2"}`}>
        {logs.length === 0 && <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{t("empty")}</div>}
        {logs.map((g) => {
          const mine = cos.filter((c) => c.logId === g.id).sort((a, b) => (orgName.get(a.orgId) ?? "").localeCompare(orgName.get(b.orgId) ?? ""));
          const total = mine.reduce((n, c) => n + c.headcount, 0);
          return (
            <article key={g.id} className="card p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-base font-bold">{t("visitOf", { date: fmtDate(g.logDate) })}</h3>
                <span className="text-[13px] text-muted">{t("onSite", { n: total })} · {who.get(g.authorId)}</span>
                <span className="ms-auto flex gap-2">
                  {texts.has(g.id) && <CopyButton text={texts.get(g.id)!} label={t("copyWhatsapp")} doneLabel={tc("copied")} />}
                  {editable && <a href={`?jour=${g.logDate}`} className="btn btn-sm">{tc("edit")}</a>}
                </span>
              </div>
              {mine.length > 0 && (
                <ul className="mt-2 divide-y divide-line text-sm">
                  {mine.map((c) => (
                    <li key={c.orgId} className="flex gap-3 py-1.5"><b className="w-28 flex-none truncate">{orgName.get(c.orgId)}</b><span className="num w-8 flex-none text-end text-muted">{c.headcount}</span><span className="min-w-0 flex-1">{c.work}</span></li>
                  ))}
                </ul>
              )}
              {g.summary && <p className="mt-2 text-sm whitespace-pre-line">{g.summary}</p>}
              {g.priorities && <div className="mt-2 text-sm"><span className="eyebrow">{t("priorities")}</span><p className="whitespace-pre-line">{g.priorities}</p></div>}
              <Photos items={photos.get(g.id)} />
              {editable && <form action={deleteLog} className="mt-2"><input type="hidden" name="logId" value={g.id} /><ConfirmButton className="text-[13px] text-muted hover:text-crit" message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton></form>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
