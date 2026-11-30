import { asc } from "drizzle-orm";
import { db } from "@/db";
import { LOCALES, ROLES, staff } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { LOCALE_NAMES, tr } from "@/lib/i18n";
import { ActionForm } from "@/components/form";
import { saveStaff } from "../../actions";

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Caisse", master: "Master" };

export default async function Team() {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const list = await db.select().from(staff).orderBy(asc(staff.createdAt), asc(staff.name));
  const fieldsFor = (s?: (typeof list)[number]) => (
    <>
      <div><label className="label">{t("Name")}<input name="name" required defaultValue={s?.name} className="field mt-1" /></label></div>
      <div><label className="label">{t("Role")}<select name="role" defaultValue={s?.role ?? "master"} className="field mt-1">{ROLES.map((r) => <option key={r} value={r}>{t(ROLE[r])}</option>)}</select></label></div>
      <div><label className="label">{t("Language")}<select name="locale" defaultValue={s?.locale ?? "fr"} className="field mt-1">{LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}</select></label></div>
      <div><label className="label">{t("Commission %")}<input name="commissionPct" type="number" min={0} max={100} defaultValue={s?.commissionPct ?? 0} className="field num mt-1" /></label></div>
      <div><label className="label">{s ? t("New PIN (leave empty to keep)") : "PIN"}<input name="pin" inputMode="numeric" pattern="\d{4,8}" autoComplete="off" required={!s} placeholder="••••" className="field num mt-1" /></label></div>
      <div><label className="label">{t("Colour")}<input name="color" type="color" defaultValue={s?.color ?? "#b0476a"} className="mt-1 block h-11 w-full cursor-pointer rounded-lg border border-line bg-surface p-1" /></label></div>
    </>
  );
  return (
    <>
      <h1 className="h1 mb-1">{t("Team")}</h1>
      <p className="mb-4 max-w-2xl text-sm text-muted">{t("Each person signs in with their own PIN. After 5 wrong PINs the account is blocked for 5 minutes. Only masters appear in the agenda.")}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((s) => (
          <ActionForm key={s.id} action={saveStaff} className={`card grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 ${s.active ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={s.id} />
            {fieldsFor(s)}
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={s.active} className="h-5 w-5" />{t("Active")}</label>
            <button className="btn btn-sm col-span-1 sm:col-start-3">{t("Save")}</button>
          </ActionForm>
        ))}
        <ActionForm action={saveStaff} resetOnOk className="card grid grid-cols-2 gap-3 border-dashed p-4 sm:grid-cols-3">
          <h2 className="eyebrow col-span-full">{t("Add a person")}</h2>
          {fieldsFor()}
          <input type="hidden" name="active" value="1" />
          <button className="btn btn-primary btn-sm col-span-full sm:col-span-1 sm:col-start-3">{t("Add")}</button>
        </ActionForm>
      </div>
    </>
  );
}
