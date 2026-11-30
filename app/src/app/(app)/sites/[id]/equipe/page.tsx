import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { addMember, removeMember } from "@/app/actions";
import { db } from "@/db";
import { organizations, projectMembers, users } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canManageTeam } from "@/lib/policy";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const manage = canManageTeam(user, loaded.ctx);
  const [t, to] = await Promise.all([getTranslations("team"), getTranslations("orgType")]);
  const people = await db.select({ u: users, org: organizations }).from(users)
    .innerJoin(organizations, eq(organizations.id, users.orgId)).where(eq(users.active, true)).orderBy(asc(organizations.name), asc(users.fullName));
  const members = await db.select().from(projectMembers).where(eq(projectMembers.projectId, id));
  const memberIds = new Set(members.map((m) => m.userId));
  // Les managers CHATTAL et les chefs de projet du client suivent le site sans y être inscrits.
  const implicit = people.filter((p) => p.u.access === "manager" && (p.org.type === "chattal" || p.org.id === loaded.project.clientOrgId));
  const listed = [...implicit.map((p) => ({ ...p, fixed: true })), ...people.filter((p) => memberIds.has(p.u.id) && !implicit.includes(p)).map((p) => ({ ...p, fixed: false }))];
  const candidates = people.filter((p) => !listed.some((l) => l.u.id === p.u.id));
  return (
    <div className="max-w-3xl space-y-4">
      <section className="card divide-y divide-line">
        {listed.map(({ u, org, fixed }) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <b className="block text-sm">{u.fullName}</b>
              <span className="block truncate text-[13px] text-muted">{org.name}{org.trade ? ` — ${org.trade}` : ""} · <span dir="ltr">{u.email}</span>{u.phone ? ` · ${u.phone}` : ""}</span>
            </div>
            <span className="pill bg-sunk text-muted">{to(org.type)}</span>
            {manage && (fixed ? <span className="text-[13px] text-muted">{t("allSites")}</span> : (
              <form action={removeMember}>
                <input type="hidden" name="projectId" value={id} /><input type="hidden" name="userId" value={u.id} />
                <button className="btn btn-sm">{t("remove")}</button>
              </form>
            ))}
          </div>
        ))}
      </section>
      {manage && (
        <form action={addMember} className="card flex flex-wrap items-end gap-3 p-4">
          <input type="hidden" name="projectId" value={id} />
          <div className="min-w-56 flex-1">
            <label className="label" htmlFor="userId">{t("addPerson")}</label>
            <select className="field" id="userId" name="userId" required defaultValue="">
              <option value="" disabled>{t("choose")}</option>
              {candidates.map(({ u, org }) => <option key={u.id} value={u.id}>{u.fullName} — {org.name}</option>)}
            </select>
          </div>
          <button className="btn btn-primary">{t("add")}</button>
          <p className="w-full text-[13px] text-muted">{t("hint")}</p>
        </form>
      )}
    </div>
  );
}
