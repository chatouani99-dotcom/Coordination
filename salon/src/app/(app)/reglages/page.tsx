import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, staff } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { timeLabel, salonDay } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "@/components/form";
import { changeSalonCode, signOutEveryone } from "../../actions";
import { SignOutAll } from "./client";

const EVENT: Record<string, string> = {
  "login.ok": "Sign-in", "login.failed": "Wrong PIN", "login.locked": "Account locked", "ticket.void": "Ticket cancelled", "ticket.discount": "Discount",
  "cash.close": "Drawer closed", "staff.update": "Account changed", "staff.create": "Account created", "service.update": "Price list changed",
  "appointment.cancelled": "Appointment cancelled", "appointment.noshow": "No-show recorded", "backup.download": "Backup downloaded",
  "security.salon_code_changed": "Salon code changed", "security.sign_out_everyone": "Everyone signed out", "settings.update": "Settings changed", "stock.remove_demo": "Examples removed",
};

export default async function Reglages() {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const s = await getSettings();
  const names = new Map((await db.select({ id: staff.id, name: staff.name }).from(staff)).map((x) => [x.id, x.name]));
  const log = await db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(120);
  const owner = me.role === "owner";
  const last = s.backup.lastAt ? new Date(s.backup.lastAt) : null;

  return (
    <>
      <h1 className="h1 mb-4">{t("Settings")}</h1>
      <div className="grid gap-4 lg:grid-cols-2">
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
      <section className="card mt-4 overflow-x-auto">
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
