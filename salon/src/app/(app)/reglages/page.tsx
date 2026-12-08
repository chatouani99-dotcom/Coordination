import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, staff } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { timeLabel, salonDay } from "@/lib/format";
import { INTL, tr } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "@/components/form";
import { changeSalonCode, signOutEveryone } from "../../actions";
import { addOpenDay, removeOpenDay, saveHours, saveRules, saveSalon } from "../../actions-settings";
import { hhmm, mad } from "@/lib/format";
import { headers } from "next/headers";
import { PrinterTools, SignOutAll } from "./client";
import { drawerBytes, testBytes } from "@/lib/escpos";
import { errorLog } from "@/db/schema";
import { noteDrawerOpened } from "../../actions";

const EVENT: Record<string, string> = {
  "login.ok": "Sign-in", "login.failed": "Wrong PIN", "login.locked": "Account locked", "ticket.void": "Ticket cancelled", "ticket.discount": "Discount",
  "cash.close": "Drawer closed", "staff.update": "Account changed", "staff.create": "Account created", "service.update": "Price list changed",
  "appointment.cancelled": "Appointment cancelled", "appointment.noshow": "No-show recorded", "backup.download": "Backup downloaded",
  "security.salon_code_changed": "Salon code changed", "security.sign_out_everyone": "Everyone signed out", "settings.update": "Settings changed", "stock.remove_demo": "Examples removed", "drawer.opened": "Drawer opened without a sale", "ticket.foreign_cash": "Payment in foreign cash", "ticket.corrected": "Ticket corrected", "staff.hours": "Working hours changed",
};

export default async function Reglages() {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const s = await getSettings();
  const names = new Map((await db.select({ id: staff.id, name: staff.name }).from(staff)).map((x) => [x.id, x.name]));
  const log = await db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(120);
  const owner = me.role === "owner";
  const errors = owner ? await db.select().from(errorLog).orderBy(desc(errorLog.createdAt)).limit(15) : [];
  const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
  const last = s.backup.lastAt ? new Date(s.backup.lastAt) : null;
  const host = (await headers()).get("host") ?? "";
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const today = salonDay();
  const upcoming = s.openDays.filter((o) => o.day >= today);
  const dayName = (d: string) => new Intl.DateTimeFormat(INTL[me.locale], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
  const METHODS = [["cash", "Cash"], ["card", "Card"], ["transfer", "Transfer"]] as const;

  return (
    <>
      <h1 className="h1 mb-4">{t("Settings")}</h1>
      <div className="mb-4 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <ActionForm action={saveSalon} className="card grid min-w-0 grid-cols-2 gap-3 p-4">
          <h2 className="eyebrow col-span-2">{t("The salon")}</h2>
          <label className="label">{t("Name")}<input name="name" required defaultValue={s.salon.name} className="field mt-1" /></label>
          <label className="label">{t("Line under the name")}<input name="tagline" defaultValue={s.salon.tagline} className="field mt-1" /></label>
          <label className="label col-span-2">{t("Address")}<input name="address" defaultValue={s.salon.address} className="field mt-1" /></label>
          <label className="label">{t("Phone")}<input name="phone" type="tel" defaultValue={s.salon.phone} className="field num mt-1" /></label>
          <label className="label">{t("WhatsApp number")}<input name="whatsapp" type="tel" defaultValue={s.salon.whatsapp} placeholder="2126…" className="field num mt-1" /></label>
          <label className="label col-span-2">{t("Google Maps link (sent with appointment messages)")}<input name="mapUrl" type="url" defaultValue={s.salon.mapUrl} placeholder="https://maps.app.goo.gl/…" className="field mt-1" /></label>
          <label className="label col-span-2">{t("Last line of the receipt")}<input name="receiptFooter" defaultValue={s.salon.receiptFooter} className="field mt-1" /></label>
          <p className="col-span-2 text-[13px] text-muted">{t("Printed on every receipt and shown on the online booking page.")}</p>
          <button className="btn btn-primary col-span-2 sm:col-span-1">{t("Save")}</button>
        </ActionForm>

        <div className="min-w-0 space-y-3">
        <ActionForm action={saveHours} className="card min-w-0 p-4">
          <h2 className="eyebrow mb-2">{t("Opening hours")}</h2>
          <div className="space-y-1.5">
            {order.map((d) => (
              <div key={d} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-20 font-semibold sm:w-24">{t(DAYS[d])}</span>
                <input type="time" name={`open${d}`} defaultValue={hhmm(s.hours[d].open)} required aria-label={`${t(DAYS[d])} ${t("opens")}`} className="num h-10 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                <input type="time" name={`close${d}`} defaultValue={hhmm(s.hours[d].close)} required aria-label={`${t(DAYS[d])} ${t("closes")}`} className="num h-10 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
                <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name={`closed${d}`} defaultChecked={s.hours[d].closed} className="h-5 w-5" />{t("Closed")}</label>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">{t("The agenda and online booking follow these hours. Each master can have her own week in Team.")}</p>
          <button className="btn btn-primary mt-3">{t("Save")}</button>
        </ActionForm>

        <section className="card min-w-0 p-4" id="open-days">
          <h2 className="eyebrow mb-1">{t("Exceptional opening days")}</h2>
          <p className="mb-2 text-[13px] text-muted">{t("Open the salon on a date it is normally closed, or with other hours that day. The whole team can be booked on that date; give a day off in Team to anyone who does not come.")}</p>
          <ul className="space-y-1 text-sm">
            {upcoming.map((o) => (
              <li key={o.day} className="flex items-center justify-between gap-2">
                <span className="num capitalize">{dayName(o.day)} · {hhmm(o.open)}–{hhmm(o.close)}</span>
                <ActionForm action={removeOpenDay}><input type="hidden" name="day" value={o.day} /><button className="btn btn-sm btn-danger !min-h-8" aria-label={t("Remove")}>✕</button></ActionForm>
              </li>
            ))}
            {!upcoming.length && <li className="text-muted">{t("No exceptional day planned.")}</li>}
          </ul>
          <ActionForm action={addOpenDay} resetOnOk className="mt-3 flex flex-wrap items-center gap-1.5">
            <input type="date" name="day" required min={today} aria-label={t("Date")} className="num h-10 rounded-lg border border-line bg-surface px-2 text-sm" />
            <input type="time" name="open" required defaultValue="10:00" aria-label={t("opens")} className="num h-10 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
            <input type="time" name="close" required defaultValue="21:00" aria-label={t("closes")} className="num h-10 w-[5.6rem] rounded-lg border border-line bg-surface px-1.5" />
            <button className="btn btn-sm">{t("Add this day")}</button>
          </ActionForm>
        </section>
        </div>

        <ActionForm action={saveRules} className="card min-w-0 space-y-4 p-4 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <h2 className="eyebrow mb-2">{t("Caisse")}</h2>
              <div className="space-y-1.5 text-sm">
                {METHODS.map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`method_${k}`} defaultChecked={s.payments.methods.includes(k)} className="h-5 w-5" />{t(label)}</label>)}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(["EUR", "USD", "GBP"] as const).map((c) => <label key={c} className="label">1 {c} =<input name={`rate${c}`} inputMode="decimal" defaultValue={mad(s.currencies[c])} aria-label={`${c} MAD`} className="field num mt-1" /></label>)}
              </div>
              <p className="text-[13px] text-muted">{t("Dirhams given for one unit when a client pays cash in that currency. 0 = not accepted. Keep them a little under the bank rate.")}</p>
              <label className="label mt-3">{t("Discount the caisse can give alone (%)")}<input name="discountLimitPct" type="number" min={0} max={100} defaultValue={s.discountLimitPct} className="field num mt-1" /></label>
            </div>
            <div>
              <h2 className="eyebrow mb-2">{t("Loyalty points")}</h2>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="loyaltyEnabled" defaultChecked={s.loyalty.enabled} className="h-5 w-5" />{t("Give points")}</label>
              <label className="label mt-2">{t("Points per 10 MAD spent")}<input name="pointsPer10Mad" type="number" min={1} max={100} defaultValue={s.loyalty.pointsPer10Mad} className="field num mt-1" /></label>
              <label className="label mt-2">{t("Value of one point (MAD)")}<input name="pointValue" inputMode="decimal" defaultValue={mad(s.loyalty.pointValueCents)} className="field num mt-1" /></label>
              <label className="label mt-2">{t("Usable from (points)")}<input name="minRedeem" type="number" min={0} defaultValue={s.loyalty.minRedeem} className="field num mt-1" /></label>
            </div>
            <div>
              <h2 className="eyebrow mb-2">{t("Online booking")}</h2>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="bookingEnabled" defaultChecked={s.booking.enabled} className="h-5 w-5" />{t("Open to clients")}</label>
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="needsConfirmation" defaultChecked={s.booking.needsConfirmation} className="h-5 w-5" />{t("The desk confirms each request")}</label>
              <label className="label mt-2">{t("Notice needed (minutes)")}<input name="leadMinutes" type="number" min={0} defaultValue={s.booking.leadMinutes} className="field num mt-1" /></label>
              <label className="label mt-2">{t("Bookable up to (days ahead)")}<input name="daysAhead" type="number" min={1} max={180} defaultValue={s.booking.daysAhead} className="field num mt-1" /></label>
              <label className="label mt-3">{t("Bookings added by masters")}
                <select name="mastersBooking" defaultValue={s.booking.masters} className="field mt-1">
                  <option value="direct">{t("Direct, in her own free slots")}</option>
                  <option value="approval">{t("The desk confirms each one")}</option>
                  <option value="off">{t("Not allowed")}</option>
                </select>
              </label>
              <p className="mt-1 text-[13px] text-muted">{t("A master only books for herself, in a free slot of her working hours. She cannot move, change or cancel an appointment.")}</p>
              {s.booking.enabled && <p className="mt-2 text-[13px] break-all">{t("Link for Instagram and WhatsApp")} : <strong className="select-all">https://{host}/reserver</strong></p>}
            </div>
          </div>
          <button className="btn btn-primary">{t("Save")}</button>
        </ActionForm>
      </div>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-4">
          <h2 className="eyebrow mb-2">{t("Backups")}</h2>
          <p className="text-sm">{t("Last automatic backup")} : <strong className="num">{last ? `${salonDay(last).split("-").reverse().join("/")} ${timeLabel(last)}` : t("never")}</strong>
            {last && Date.now() - last.getTime() > 36 * 3600000 && <span className="pill ml-2 bg-crit-soft text-crit">!</span>}</p>
          <p className="mt-1 text-[13px] text-muted">{t("A copy of all the data is saved on the server every day, and before every update. The last 45 are kept.")}</p>
          {owner && <>
            <a href="/api/backup" className="btn mt-3">{t("Download a copy")}</a>
            <p className="mt-2 text-[13px] text-muted">{t("Download one every week and keep it outside the salon (your phone, Google Drive). It contains client names and phone numbers: keep it private.")}</p>
          </>}
        </section>
        {owner && (
          <section className="card space-y-4 p-4">
            <h2 className="eyebrow">{t("Security")}</h2>
            <ActionForm action={changeSalonCode} resetOnOk className="flex flex-wrap gap-2">
              <input name="code" required minLength={8} autoComplete="off" aria-label={t("Salon code")} placeholder={t("New salon code (8 characters or more)")} className="field min-w-48 flex-1" />
              <button className="btn">{t("Change the code")}</button>
              <p className="basis-full text-[13px] text-muted">{t("Every device, including this one, will have to type the new code. Change it if the code was shared outside the team or a device is lost.")}</p>
            </ActionForm>
            <SignOutAll action={signOutEveryone} label={t("Sign everyone out")} hint={t("Everyone, you included, types their PIN again.")} />
          </section>
        )}
      </div>
      <section className="card mt-4 p-4">
        <h2 className="eyebrow mb-2">{t("Receipt printer and cash drawer (tablet)")}</h2>
        <PrinterTools test={b64(testBytes(s.salon.name))} drawer={b64(drawerBytes())} onDrawer={noteDrawerOpened} labels={{ test: t("Print a test ticket"), drawer: t("Open the cash drawer"), usb: t("Print by USB cable, without an app"), usbOn: t("USB printing is on for this device: receipts and the drawer now go straight to the printer."), usbOff: t("Go back to the RawBT app"), failed: t("The printer did not answer. Check the USB cable, then try again.") }} />
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px] text-muted">
          <li>{t("Install the RawBT app on the tablet and connect the printer in it (USB cable with an OTG adapter, Bluetooth or Wi-Fi).")}</li>
          <li>{t("Press “Print a test ticket”. If the tablet asks which app to use, choose RawBT and “always”.")}</li>
          <li>{t("The drawer opens only if its cable is plugged into the back of the printer. Its key locks it or opens it by hand.")}</li>
          <li>{t("Without RawBT: plug the printer into the tablet with a USB cable (OTG adapter), open this page in Chrome and press “Print by USB cable, without an app”. Choose the printer in the list and allow it.")}</li>
          <li>{t("Then, on any receipt, choose the tablet printing mode once: receipts print by themselves after each payment.")}</li>
        </ol>
      </section>
      {owner && errors.length > 0 && (
        <section className="card mt-4 min-w-0 overflow-x-auto">
          <h2 className="eyebrow px-3 pt-3">{t("Technical errors")}</h2>
          <table className="tbl mt-1"><tbody>
            {errors.map((e) => <tr key={e.id}><td className="num whitespace-nowrap">{salonDay(e.createdAt).slice(5).split("-").reverse().join("/")} {timeLabel(e.createdAt)}</td><td>{e.place}</td><td className="text-[13px] break-all text-muted">{e.message}</td></tr>)}
          </tbody></table>
        </section>
      )}
      <section className="card mt-4 min-w-0 overflow-x-auto">
        <h2 className="eyebrow px-3 pt-3">{t("Activity log")}</h2>
        <table className="tbl mt-1">
          <thead><tr><th>{t("When")}</th><th>{t("Who")}</th><th>{t("What")}</th><th /></tr></thead>
          <tbody>
            {log.map((e) => (
              <tr key={e.id}>
                <td className="num whitespace-nowrap">{salonDay(e.createdAt).slice(5).split("-").reverse().join("/")} {timeLabel(e.createdAt)}</td>
                <td>{names.get(e.staffId ?? "") ?? "—"}</td>
                <td className={e.action === "login.locked" || e.action === "ticket.void" ? "font-semibold text-crit" : ""}>{t(EVENT[e.action] ?? e.action)}</td>
                <td className="num text-[13px] text-muted">{e.entity === "ticket" ? `#${e.entityId}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
