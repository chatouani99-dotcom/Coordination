import Link from "next/link";
import { desc, eq, like, or } from "drizzle-orm";
import { db } from "@/db";
import { appointments, clientPackages, clients, tickets } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { requireDesk } from "@/lib/auth";
import { hhmm, mad } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { ActionForm } from "@/components/form";
import { saveClient } from "../../actions";

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string; c?: string }> }) {
  const me = await requireDesk();
  const t = tr(me.locale);
  const { q = "", c } = await searchParams;
  const term = q.trim();
  const list = await db.select().from(clients)
    .where(term ? or(like(clients.name, `%${term}%`), like(clients.phone, `%${term.replace(/[^\d+]/g, "") || term}%`)) : undefined)
    .orderBy(desc(clients.createdAt)).limit(100);
  const [sel] = c ? await db.select().from(clients).where(eq(clients.id, c)) : [];
  const visits = sel ? await db.select().from(tickets).where(eq(tickets.clientId, sel.id)).orderBy(desc(tickets.id)).limit(30) : [];
  const booked = sel ? await db.select().from(appointments).where(eq(appointments.clientId, sel.id)).orderBy(desc(appointments.day)).limit(30) : [];
  const packs = sel ? (await db.select().from(clientPackages).where(eq(clientPackages.clientId, sel.id))).filter((p) => p.sessionsLeft > 0) : [];
  const loyalty = (await getSettings()).loyalty;
  const noShows = booked.filter((a) => a.status === "noshow").length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section className="min-w-0">
        <form className="mb-3 flex gap-2">
          <input name="q" defaultValue={q} aria-label={t("Search")} placeholder={t("Name or phone")} className="field" />
          <button className="btn">{t("Search")}</button>
        </form>
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{t("Client")}</th><th>{t("Phone")}</th><th /></tr></thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id} className={x.id === sel?.id ? "bg-brand-soft" : ""}>
                  <td className="font-semibold">{x.name}</td><td className="num">{x.phone ?? "—"}</td>
                  <td className="text-right"><Link href={`/clients?c=${x.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="btn btn-sm">{t("Open")}</Link></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={3} className="!py-5 text-muted">{t("No client found. Clients are added automatically when you book with a phone number.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <aside className="space-y-4">
        <ActionForm key={sel?.id ?? "new"} action={saveClient} resetOnOk={!sel} className="card space-y-3 p-4">
          <h2 className="eyebrow">{sel ? t("Client file") : t("New client")}</h2>
          {sel && <input type="hidden" name="id" value={sel.id} />}
          <div><label className="label" htmlFor="c-name">{t("Name")}</label><input id="c-name" name="name" required defaultValue={sel?.name} className="field" /></div>
          <div><label className="label" htmlFor="c-phone">{t("Phone")}</label><input id="c-phone" name="phone" type="tel" defaultValue={sel?.phone ?? ""} className="field num" /></div>
          <div><label className="label" htmlFor="c-notes">{t("Notes (shape, colours, allergies…)")}</label><textarea id="c-notes" name="notes" rows={3} defaultValue={sel?.notes ?? ""} className="field" /></div>
          <div className="flex gap-2"><button className="btn btn-primary">{t("Save")}</button>{sel && <Link href="/clients" className="btn">{t("New client")}</Link>}</div>
        </ActionForm>
        {sel && (
          <div className="card p-4">
            <Link href={`/agenda?rebook=${sel.id}`} className="btn btn-primary mb-3 w-full">↻ {t("Book her again")}</Link>
            {(loyalty.enabled || packs.length > 0) && (
              <div className="mb-3 space-y-1 rounded-lg bg-brand-soft p-2.5 text-sm">
                {loyalty.enabled && <div><strong className="num">{sel.points}</strong> {t("points")}</div>}
                {packs.map((p) => <div key={p.id}>{p.name} · <strong className="num">{p.sessionsLeft}</strong>/{p.sessionsTotal} {t("left")}{p.expiresOn ? <span className="num text-muted"> · {p.expiresOn.split("-").reverse().join("/")}</span> : null}</div>)}
              </div>
            )}
            <h2 className="eyebrow mb-2">{t("History")}</h2>
            <p className="num text-sm">{visits.filter((v) => v.status === "paid").length} {t("visits")} · {mad(visits.filter((v) => v.status === "paid").reduce((n, v) => n + v.totalCents, 0))} MAD{noShows ? <span className="pill ml-2 bg-crit-soft text-crit">{noShows} {t("No-show")}</span> : null}</p>
            <ul className="mt-2 divide-y divide-line text-sm">
              {booked.map((a) => <li key={a.id} className="py-1.5"><span className="num text-muted">{a.day} {hhmm(a.startMin)}</span> · {a.items.map((i) => i.name).join(" + ")}</li>)}
              {!booked.length && <li className="py-2 text-muted">{t("No appointment yet.")}</li>}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
