import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { createReserve, deleteReserve, moveReserve, updateReserve } from "@/app/actions-site";
import { db } from "@/db";
import { SEVERITIES, lots, organizations, reserveEvents, reserves, users, type ReserveStatus } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canCreateReserve, canEditReserve, canMoveReserve } from "@/lib/policy";
import { today } from "@/lib/progress";
import { shortDateTime } from "@/lib/time";
import { fmtDate } from "@/components/ui";
import { ConfirmButton, PhotoInput } from "@/components/client";
import { Photos, attachmentsFor } from "@/components/photos";

const TONE: Record<ReserveStatus, string> = { ouverte: "bg-crit-soft text-crit", en_cours: "bg-warn-soft text-warn", a_verifier: "bg-info-soft text-info", levee: "bg-ok-soft text-ok" };
const SEV = { majeure: "bg-crit", moyenne: "bg-warn", mineure: "bg-info" } as const;
const FILTERS = ["actives", "ouverte", "en_cours", "a_verifier", "levee", "toutes"] as const;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ etat?: string; lot?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const [t, tc] = await Promise.all([getTranslations("reserve"), getTranslations("common")]);
  const [ls, rs, events, people, orgs, photos] = await Promise.all([
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select().from(reserves).where(eq(reserves.projectId, id)).orderBy(desc(reserves.createdAt)),
    db.select({ e: reserveEvents, projectId: reserves.projectId }).from(reserveEvents).innerJoin(reserves, eq(reserves.id, reserveEvents.reserveId)).where(eq(reserves.projectId, id)).orderBy(asc(reserveEvents.createdAt)),
    db.select({ id: users.id, name: users.fullName }).from(users),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
    attachmentsFor(id, "reserve"),
  ]);
  const lotOf = new Map(ls.map((l) => [l.id, l])), who = new Map(people.map((p) => [p.id, p.name])), orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const filter = (FILTERS as readonly string[]).includes(sp.etat ?? "") ? sp.etat! : "actives";
  const order = { majeure: 0, moyenne: 1, mineure: 2 };
  const shown = rs.filter((r) => (filter === "toutes" || (filter === "actives" ? r.status !== "levee" : r.status === filter)) && (!sp.lot || r.lotId === sp.lot))
    .sort((a, b) => order[a.severity] - order[b.severity] || (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"));
  const creatable = ls.filter((l) => canCreateReserve(user, loaded.ctx, l));
  const editable = canEditReserve(user, loaded.ctx);
  const on = today();
  const count = (f: string) => rs.filter((r) => f === "toutes" || (f === "actives" ? r.status !== "levee" : r.status === f)).length;
  const NEXT: ReserveStatus[] = ["en_cours", "a_verifier", "levee", "ouverte"];

  const Fields = ({ r }: { r?: (typeof rs)[number] }) => (
    <>
      <div><label className="label">{t("title")}</label><input className="field" name="title" defaultValue={r?.title} required minLength={2} placeholder={t("titlePlaceholder")} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">{t("lot")}</label>
          <select className="field" name="lotId" defaultValue={r?.lotId} required>
            {(r ? ls : creatable).map((l) => <option key={l.id} value={l.id}>{l.name}{l.contractorOrgId ? ` — ${orgName.get(l.contractorOrgId)}` : ""}</option>)}
          </select></div>
        <div><label className="label">{t("zone")}</label><input className="field" name="zone" defaultValue={r?.zone ?? ""} /></div>
        <div><label className="label">{t("severity")}</label>
          <select className="field" name="severity" defaultValue={r?.severity ?? "moyenne"}>{SEVERITIES.map((s) => <option key={s} value={s}>{t(`sev_${s}`)}</option>)}</select></div>
        <div><label className="label">{t("dueDate")}</label><input className="field" type="date" name="dueDate" defaultValue={r?.dueDate ?? ""} /></div>
      </div>
      <div><label className="label">{t("description")}</label><textarea className="field min-h-20" name="description" defaultValue={r?.description ?? ""} /></div>
    </>
  );

  return (
    <div className="space-y-4">
      {creatable.length > 0 && (
        <details className="card p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand">+ {t("new")}</summary>
          <form action={createReserve} className="mt-3 space-y-3">
            <input type="hidden" name="projectId" value={id} />
            <Fields />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PhotoInput label={t("photos")} busyLabel={tc("compressing")} />
              <button className="btn btn-primary">{t("create")}</button>
            </div>
          </form>
        </details>
      )}
      <nav className="flex flex-wrap gap-1.5">
        {FILTERS.filter((f) => f === filter || f === "actives" || f === "toutes" || count(f) > 0).map((f) => (
          <Link key={f} href={`?etat=${f}${sp.lot ? `&lot=${sp.lot}` : ""}`} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${filter === f ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:text-ink"}`}>
            {t(`filter_${f}`)} <span className="num opacity-70">{count(f)}</span>
          </Link>
        ))}
      </nav>
      {shown.length === 0 && <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{t("empty")}</div>}
      <div className="space-y-3">
        {shown.map((r) => {
          const lot = lotOf.get(r.lotId)!;
          const late = !!r.dueDate && r.dueDate < on && r.status !== "levee";
          const hist = events.filter((x) => x.e.reserveId === r.id);
          const moves = NEXT.filter((to) => canMoveReserve(user, loaded.ctx, lot, r.status, to) && !(to === "ouverte" && r.status !== "a_verifier" && r.status !== "levee"));
          return (
            <article key={r.id} className="card flex overflow-hidden">
              <div className={`w-1.5 flex-none ${SEV[r.severity]}`} title={t(`sev_${r.severity}`)} />
              <div className="min-w-0 flex-1 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-bold">{r.title}</h3>
                  <span className={`pill ${TONE[r.status]}`}>{t(`st_${r.status}`)}</span>
                  {late && <span className="pill bg-crit-soft text-crit">{t("late")}</span>}
                </div>
                <div className="mt-0.5 text-[13px] text-muted">
                  {lot.name}{lot.contractorOrgId ? ` · ${orgName.get(lot.contractorOrgId)}` : ""}{r.zone ? ` · ${r.zone}` : ""} · {t(`sev_${r.severity}`)}
                  {r.dueDate && <> · {t("due")} <span className={`num ${late ? "font-semibold text-crit" : ""}`}>{fmtDate(r.dueDate)}</span></>}
                </div>
                {r.description && <p className="mt-1.5 text-sm whitespace-pre-line">{r.description}</p>}
                <Photos items={photos.get(r.id)} />
                {hist.length > 0 && (
                  <ul className="mt-2 space-y-0.5 border-s-2 border-line ps-2.5 text-[12.5px] text-muted">
                    {hist.slice(-5).map(({ e }) => (
                      <li key={e.id}><span className="num">{shortDateTime(e.createdAt)}</span> · {t(`st_${e.toStatus}`)} · {who.get(e.actorId)}{e.comment ? ` — ${e.comment}` : ""}</li>
                    ))}
                  </ul>
                )}
                {moves.length > 0 && (
                  <form action={moveReserve} className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <input type="hidden" name="reserveId" value={r.id} />
                    <input className="field min-w-40 flex-1 !py-1.5 text-sm" name="comment" placeholder={t("commentPlaceholder")} />
                    <PhotoInput label={t("photos")} busyLabel={tc("compressing")} />
                    {moves.map((to) => (
                      <button key={to} name="to" value={to} className={`btn btn-sm ${to === "levee" ? "!border-ok !bg-ok !text-white" : to === "ouverte" ? "text-crit" : "btn-primary"}`}>{t(`go_${to}`)}</button>
                    ))}
                  </form>
                )}
                {editable && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tc("edit")}</summary>
                    <form action={updateReserve} className="mt-2 space-y-3 rounded-lg bg-sunk/60 p-3">
                      <input type="hidden" name="reserveId" value={r.id} />
                      <Fields r={r} />
                      <div className="flex justify-between gap-2">
                        <ConfirmButton formAction={deleteReserve} message={tc("confirmDelete")}>{tc("delete")}</ConfirmButton>
                        <button className="btn btn-sm btn-primary">{tc("save")}</button>
                      </div>
                    </form>
                  </details>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
