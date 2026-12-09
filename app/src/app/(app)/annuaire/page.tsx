import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { createOrganization, createUser } from "@/app/actions";
import { db } from "@/db";
import { ORG_TYPES, organizations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canGrantManager, canManageDirectory, isChattal, isChattalManager } from "@/lib/policy";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; invitation?: string; pour?: string }> }) {
  const user = await requireUser();
  if (!canManageDirectory(user)) notFound();
  const sp = await searchParams;
  const [t, to] = await Promise.all([getTranslations("dir"), getTranslations("orgType")]);
  const [orgs, people] = await Promise.all([
    db.select().from(organizations).orderBy(asc(organizations.type), asc(organizations.name)),
    db.select().from(users).orderBy(asc(users.fullName)),
  ]);
  const orgTypes = ORG_TYPES.filter((x) => isChattalManager(user) || (x !== "chattal" && x !== "client"));
  const joinable = orgs.filter((o) => o.type === "chattal" ? isChattal(user) : o.type === "client" ? isChattalManager(user) || o.id === user.orgId : true);
  const canGrant = orgs.some((o) => canGrantManager(user, o.id, o.type));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {sp.invitation && (
        <div className="rounded-xl border border-ok bg-ok-soft p-4 text-sm">
          <b>{t("inviteReady", { name: sp.pour ?? "" })}</b>
          <p className="mt-1">{t("inviteHint")}</p>
          <code dir="ltr" className="mt-2 block rounded-lg bg-surface p-2 text-[13px] break-all select-all">{sp.invitation}</code>
        </div>
      )}
      {sp.erreur === "email" && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("emailTaken")}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <details className="card">
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("newOrg")}</summary>
          <form action={createOrganization} className="space-y-3 px-4 pb-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">{t("orgName")}</label><input className="field" name="name" required minLength={2} /></div>
            <div><label className="label">{t("orgType")}</label><select className="field" name="type" defaultValue="entreprise">{orgTypes.map((x) => <option key={x} value={x}>{to(x)}</option>)}</select></div>
            <div><label className="label">{t("trade")}</label><input className="field" name="trade" placeholder={t("tradePlaceholder")} /></div>
            <div><label className="label">{t("phone")}</label><input className="field" name="phone" dir="ltr" /></div>
            <div className="sm:col-span-2"><label className="label">{t("email")}</label><input className="field" type="email" name="email" dir="ltr" /></div>
          </div>
          <button className="btn btn-primary">{t("createOrg")}</button>
        </form>
        </details>
        <details className="card" open={sp.erreur === "email"}>
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("newUser")}</summary>
          <form action={createUser} className="space-y-3 px-4 pb-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">{t("fullName")}</label><input className="field" name="fullName" required minLength={2} /></div>
            <div><label className="label">{t("email")}</label><input className="field" type="email" name="email" required dir="ltr" /></div>
            <div><label className="label">{t("phone")}</label><input className="field" name="phone" dir="ltr" /></div>
            <div><label className="label">{t("org")}</label><select className="field" name="orgId" required>{joinable.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
            <div className="sm:col-span-2">
              <label className="label">{t("access")}</label>
              <select className="field" name="access" defaultValue="standard">
                <option value="standard">{t("accessStandard")}</option>
                {canGrant && <option value="manager">{t("accessManager")}</option>}
              </select>
              <p className="mt-1 text-[13px] text-muted">{t("accessHint")}</p>
            </div>
          </div>
          <button className="btn btn-primary">{t("createUser")}</button>
        </form>
        </details>
      </div>
      <section className="card divide-y divide-line">
        {orgs.map((o) => {
          const staff = people.filter((p) => p.orgId === o.id);
          return (
            <div key={o.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <b>{o.name}</b>
                <span className="pill bg-sunk text-muted">{to(o.type)}</span>
                {o.trade && <span className="text-[13px] text-muted">{o.trade}</span>}
              </div>
              {staff.length ? (
                <ul className="mt-1 space-y-0.5 text-sm">
                  {staff.map((p) => (
                    <li key={p.id} className="flex flex-wrap gap-x-2 text-muted">
                      <span className="font-medium text-ink">{p.fullName}</span><span dir="ltr">{p.email}</span>
                      {p.access === "manager" && <span className="font-semibold text-brand">{t("managerTag")}</span>}
                      {!p.passwordHash && <span className="text-warn">{t("pendingTag")}</span>}
                    </li>
                  ))}
                </ul>
              ) : <div className="mt-1 text-[13px] text-muted">{t("noUsers")}</div>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
