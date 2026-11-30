import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { createProject } from "@/app/actions";
import { db } from "@/db";
import { PHASES, organizations } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canCreateProject } from "@/lib/policy";

const FORMATS = ["Carrefour Market", "Carrefour Hyper", "Atacadão", "Supeco", "Autre"];

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const user = await requireUser();
  const clients = (await db.select().from(organizations).where(eq(organizations.type, "client")).orderBy(asc(organizations.name)))
    .filter((c) => canCreateProject(user, c.id));
  if (!clients.length) notFound();
  const { erreur } = await searchParams;
  const [t, tp, tc] = await Promise.all([getTranslations("site"), getTranslations("phase"), getTranslations("common")]);
  return (
    <form action={createProject} className="card mx-auto max-w-2xl space-y-4 p-5">
      <h1 className="text-xl font-bold">{t("newTitle")}</h1>
      <p className="text-sm text-muted">{t("newHint")}</p>
      {erreur === "code" && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("codeTaken")}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">{t("name")}</label><input className="field" id="name" name="name" placeholder="CRFM …" required minLength={2} /></div>
        <div><label className="label" htmlFor="code">{t("code")}</label><input className="field" id="code" name="code" placeholder="CRFM-…" required minLength={2} dir="ltr" /></div>
        <div><label className="label" htmlFor="city">{t("city")}</label><input className="field" id="city" name="city" /></div>
        <div><label className="label" htmlFor="format">{t("format")}</label><select className="field" id="format" name="format">{FORMATS.map((f) => <option key={f}>{f}</option>)}</select></div>
        <div><label className="label" htmlFor="clientOrgId">{t("client")}</label><select className="field" id="clientOrgId" name="clientOrgId">{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="label" htmlFor="phase">{t("phase")}</label><select className="field" id="phase" name="phase" defaultValue="lancement">{PHASES.map((ph) => <option key={ph} value={ph}>{tp(ph)}</option>)}</select></div>
        <div><label className="label" htmlFor="kickoffDate">{t("kickoff")}</label><input className="field" type="date" id="kickoffDate" name="kickoffDate" /></div>
        <div><label className="label" htmlFor="startDate">{t("start")}</label><input className="field" type="date" id="startDate" name="startDate" /></div>
        <div><label className="label" htmlFor="targetOpeningDate">{t("targetOpening")}</label><input className="field" type="date" id="targetOpeningDate" name="targetOpeningDate" /></div>
      </div>
      <div className="flex justify-end gap-2">
        <Link href="/" className="btn">{tc("cancel")}</Link>
        <button className="btn btn-primary">{t("create")}</button>
      </div>
    </form>
  );
}
