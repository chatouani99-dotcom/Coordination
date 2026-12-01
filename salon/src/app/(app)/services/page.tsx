import { asc } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { mad } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { ActionForm } from "@/components/form";
import { saveService } from "../../actions";
import { savePackage } from "../../actions-settings";
import { packages } from "@/db/schema";

export default async function Services() {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const list = await db.select().from(services).orderBy(asc(services.sort));
  const cats = [...new Set(list.map((s) => s.category))];
  const pkgs = await db.select().from(packages).orderBy(asc(packages.name));
  const svcOptions = list.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  const head = (
    <div className="eyebrow hidden grid-cols-[1.2fr_2fr_90px_80px_auto_auto_auto] gap-2 px-3 md:grid">
      <span>{t("Category")}</span><span>{t("Name")}</span><span>{t("Price")} MAD</span><span>{t("Minutes")}</span><span>{t("\"From\" price")}</span><span>{t("Active")}</span><span />
    </div>
  );
  return (
    <>
      <h1 className="h1 mb-1">{t("Services")}</h1>
      <p className="mb-4 max-w-2xl text-sm text-muted">{t("A \"from\" price lets the desk raise the price on the ticket (nail art, long sets). Other prices are fixed at the desk. Durations set the length of the booking.")}</p>
      <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="space-y-2">
        {head}
        {list.map((s) => (
          <ActionForm key={s.id} action={saveService} className={`card grid grid-cols-2 items-center gap-2 p-2 md:grid-cols-[1.2fr_2fr_90px_80px_auto_auto_auto] ${s.active ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={s.id} />
            <input name="category" list="cats" required defaultValue={s.category} aria-label={t("Category")} className="field" />
            <input name="name" required defaultValue={s.name} aria-label={t("Name")} className="field" />
            <input name="price" required inputMode="decimal" defaultValue={mad(s.priceCents)} aria-label={t("Price")} className="field num" />
            <input name="durationMin" required type="number" min={5} step={5} defaultValue={s.durationMin} aria-label={t("Minutes")} className="field num" />
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="variablePrice" defaultChecked={s.variablePrice} className="h-5 w-5" /><span className="md:hidden">{t("\"From\" price")}</span></label>
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="active" defaultChecked={s.active} className="h-5 w-5" /><span className="md:hidden">{t("Active")}</span></label>
            <button className="btn btn-sm">{t("Save")}</button>
          </ActionForm>
        ))}
      </div>
      <h2 className="eyebrow mt-6 mb-2">{t("Add a service")}</h2>
      <ActionForm action={saveService} resetOnOk className="card grid grid-cols-2 items-center gap-2 p-2 md:grid-cols-[1.2fr_2fr_90px_80px_auto_auto]">
        <input name="category" list="cats" required placeholder={t("Category")} aria-label={t("Category")} className="field" />
        <input name="name" required placeholder={t("Name")} aria-label={t("Name")} className="field" />
        <input name="price" required inputMode="decimal" placeholder={t("Price")} aria-label={t("Price")} className="field num" />
        <input name="durationMin" required type="number" min={5} step={5} defaultValue={60} aria-label={t("Minutes")} className="field num" />
        <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="variablePrice" className="h-5 w-5" />{t("\"From\" price")}</label>
        <input type="hidden" name="active" value="1" />
        <button className="btn btn-primary btn-sm">{t("Add")}</button>
      </ActionForm>

      <h2 className="h1 mt-8 mb-1">{t("Packages")}</h2>
      <p className="mb-3 max-w-2xl text-sm text-muted">{t("Several sessions of one service, paid in advance at a better price. Sold at the caisse; each visit then takes one session from the client's package.")}</p>
      <div className="space-y-2">
        {pkgs.map((p) => (
          <ActionForm key={p.id} action={savePackage} className={`card grid grid-cols-2 items-end gap-2 p-2 md:grid-cols-[2fr_2fr_80px_100px_90px_auto_auto] ${p.active ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={p.id} />
            <input name="name" required defaultValue={p.name} aria-label={t("Name")} className="field" />
            <select name="serviceId" defaultValue={p.serviceId} aria-label={t("Service")} className="field">{svcOptions}</select>
            <input name="sessions" type="number" min={2} max={50} required defaultValue={p.sessions} aria-label={t("Sessions")} className="field num" />
            <input name="price" required inputMode="decimal" defaultValue={mad(p.priceCents)} aria-label={t("Price")} className="field num" />
            <input name="validDays" type="number" min={7} required defaultValue={p.validDays} aria-label={t("Valid (days)")} className="field num" />
            <label className="flex items-center gap-1.5 pb-2 text-[13px]"><input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5" />{t("Active")}</label>
            <button className="btn btn-sm">{t("Save")}</button>
          </ActionForm>
        ))}
        <ActionForm action={savePackage} resetOnOk className="card grid grid-cols-2 items-end gap-2 border-dashed p-2 md:grid-cols-[2fr_2fr_80px_100px_90px_auto]">
          <label className="text-[13px] text-muted">{t("Name")}<input name="name" required placeholder="5 × Refill S" className="field" /></label>
          <label className="text-[13px] text-muted">{t("Service")}<select name="serviceId" className="field">{svcOptions}</select></label>
          <label className="text-[13px] text-muted">{t("Sessions")}<input name="sessions" type="number" min={2} max={50} required defaultValue={5} className="field num" /></label>
          <label className="text-[13px] text-muted">{t("Price")}<input name="price" required inputMode="decimal" className="field num" /></label>
          <label className="text-[13px] text-muted">{t("Valid (days)")}<input name="validDays" type="number" min={7} required defaultValue={180} className="field num" /></label>
          <input type="hidden" name="active" value="1" />
          <button className="btn btn-primary btn-sm">{t("Add")}</button>
        </ActionForm>
      </div>
    </>
  );
}
