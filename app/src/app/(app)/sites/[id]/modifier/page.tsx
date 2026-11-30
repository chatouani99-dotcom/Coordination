import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { updateProject } from "@/app/actions";
import { PHASES } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { isStaff } from "@/lib/policy";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded || !isStaff(user, loaded.ctx)) notFound();
  const p = loaded.project;
  const [t, tp, tc] = await Promise.all([getTranslations("site"), getTranslations("phase"), getTranslations("common")]);
  const D = ({ name, label, value }: { name: string; label: string; value: string | null }) => (
    <div><label className="label" htmlFor={name}>{label}</label><input className="field" type="date" id={name} name={name} defaultValue={value ?? ""} /></div>
  );
  return (
    <form action={updateProject} className="card max-w-2xl space-y-4 p-5">
      <input type="hidden" name="projectId" value={p.id} />
      <div><label className="label" htmlFor="name">{t("name")}</label><input className="field" id="name" name="name" defaultValue={p.name} required /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="city">{t("city")}</label><input className="field" id="city" name="city" defaultValue={p.city ?? ""} /></div>
        <div>
          <label className="label" htmlFor="phase">{t("phase")}</label>
          <select className="field" id="phase" name="phase" defaultValue={p.phase}>{PHASES.map((ph) => <option key={ph} value={ph}>{tp(ph)}</option>)}</select>
        </div>
      </div>
      <div><label className="label" htmlFor="address">{t("address")}</label><input className="field" id="address" name="address" defaultValue={p.address ?? ""} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <D name="kickoffDate" label={t("kickoff")} value={p.kickoffDate} />
        <D name="startDate" label={t("start")} value={p.startDate} />
        <D name="targetOpeningDate" label={t("targetOpening")} value={p.targetOpeningDate} />
        <D name="openingDate" label={t("opening")} value={p.openingDate} />
      </div>
      <div><label className="label" htmlFor="notes">{t("notes")}</label><textarea className="field min-h-24" id="notes" name="notes" defaultValue={p.notes ?? ""} /></div>
      <div className="flex justify-end gap-2">
        <Link href={`/sites/${p.id}`} className="btn">{tc("cancel")}</Link>
        <button className="btn btn-primary">{tc("save")}</button>
      </div>
    </form>
  );
}
