import { asc } from "drizzle-orm";
import { db } from "@/db";
import { LOCALES, ROLES, staff } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { LOCALE_NAMES, tr } from "@/lib/i18n";
import { ActionForm } from "@/components/form";
import { saveStaff } from "../../actions";
import { addBreak, removeBreak, saveStaffHours } from "../../actions-settings";
import { staffBreaks, staffHours } from "@/db/schema";
import { hhmm } from "@/lib/format";
import { getSettings } from "@/lib/settings";

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Caisse", master: "Master" };

export default async function Team() {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const list = await db.select().from(staff).orderBy(asc(staff.createdAt), asc(staff.name));
  const hours = await db.select().from(staffHours);
  const breaks = await db.select().from(staffBreaks).orderBy(asc(staffBreaks.startMin));
  const salon = (await getSettings()).hours;
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], order = [1, 2, 3, 4, 5, 6, 0];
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
      <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        {list.map((s) => (
          <ActionForm key={s.id} action={saveStaff} className={`card grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 ${s.active ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={s.id} />
            {fieldsFor(s)}
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={s.active} className="h-5 w-5" />{t("Active")}</label>
            <button className="btn btn-sm col-span-1 sm:col-start-3">{t("Save")}</button>
          </ActionForm>
        ))}
      </div>
      <h2 className="h1 mt-8 mb-1">{t("Working hours and breaks")}</h2>
      <p className="mb-4 max-w-2xl text-sm text-muted">{t("Outside these hours a master is greyed out in the agenda and cannot be booked online. The desk can still book her after a warning.")}</p>
      <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        {list.filter((m) => m.role === "master" && m.active).map((m) => {
          const mine = hours.filter((h) => h.staffId === m.id), custom = mine.length > 0;
          return (
            <section key={m.id} className="card min-w-0 p-4">
              <h3 className="mb-2 flex items-center gap-2 font-bold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}</h3>
              <ActionForm action={saveStaffHours}>
                <input type="hidden" name="staffId" value={m.id} />
                <label className="mb-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="custom" defaultChecked={custom} className="h-5 w-5" />{t("Has her own week (otherwise follows the salon's hours)")}</label>
                <div className="space-y-1">
                  {order.map((d) => { const h = mine.find((x) => x.weekday === d); return (
                    <div key={d} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 text-sm">
                      <input type="checkbox" name={`works${d}`} defaultChecked={custom ? !!h : !salon[d].closed} aria-label={t(DAYS[d])} className="h-5 w-5" />
                      <span>{t(DAYS[d])}</span>
                      <input type="time" name={`from${d}`} defaultValue={hhmm(h?.startMin ?? salon[d].open)} aria-label={`${t(DAYS[d])} ${t("opens")}`} className="num h-9 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                      <input type="time" name={`to${d}`} defaultValue={hhmm(h?.endMin ?? salon[d].close)} aria-label={`${t(DAYS[d])} ${t("closes")}`} className="num h-9 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                    </div>); })}
                </div>
                <button className="btn btn-sm mt-3">{t("Save")}</button>
              </ActionForm>
              <h4 className="eyebrow mt-4 mb-1.5">{t("Breaks and days off")}</h4>
              <ul className="space-y-1 text-sm">
                {breaks.filter((b) => b.staffId === m.id).map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2">
                    <span className="num">{b.day ? b.day.split("-").reverse().join("/") : `${t("every")} ${t(DAYS[b.weekday ?? 0])}`} · {hhmm(b.startMin)}–{hhmm(b.endMin)}{b.label ? ` · ${b.label}` : ""}</span>
                    <ActionForm action={removeBreak}><input type="hidden" name="id" value={b.id} /><button className="btn btn-sm btn-danger !min-h-8" aria-label={t("Remove")}>✕</button></ActionForm>
                  </li>
                ))}
              </ul>
              <ActionForm action={addBreak} resetOnOk className="mt-2 flex flex-wrap items-center gap-1.5">
                <input type="hidden" name="staffId" value={m.id} />
                <select name="when" aria-label={t("When")} className="h-9 rounded-lg border border-line bg-surface px-1.5 text-[13px]" defaultValue="1">
                  {order.map((d) => <option key={d} value={d}>{t("every")} {t(DAYS[d])}</option>)}
                </select>
                <input type="time" name="from" required defaultValue="13:00" aria-label={t("From")} className="num h-9 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                <input type="time" name="to" required defaultValue="14:00" aria-label={t("To")} className="num h-9 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                <input name="label" placeholder={t("Reason")} aria-label={t("Reason")} className="h-9 min-w-24 flex-1 rounded-lg border border-line px-2 text-sm" />
                <button className="btn btn-sm">{t("Add")}</button>
              </ActionForm>
              <ActionForm action={addBreak} resetOnOk className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <input type="hidden" name="staffId" value={m.id} /><input type="hidden" name="from" value="00:00" /><input type="hidden" name="to" value="23:59" />
                <input type="date" name="when" required aria-label={t("Day off")} className="num h-9 rounded-lg border border-line bg-surface px-2 text-sm" />
                <input name="label" placeholder={t("Day off")} aria-label={t("Reason")} className="h-9 min-w-24 flex-1 rounded-lg border border-line px-2 text-sm" />
                <button className="btn btn-sm">{t("Add a day off")}</button>
              </ActionForm>
            </section>
          );
        })}
      </div>
      <div className="mt-6 grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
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
