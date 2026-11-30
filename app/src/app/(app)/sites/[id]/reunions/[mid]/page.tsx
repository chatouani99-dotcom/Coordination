import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { cancelMeeting, saveMeetingAction, saveMinutes, sendMinutes, toggleMeetingAction } from "@/app/actions-site";
import { db } from "@/db";
import { ATTENDANCE, lots, meetingActions, meetingParticipants, meetings, organizations } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { projectOrgs, projectPeople } from "@/lib/audience";
import { canManageMeetings } from "@/lib/policy";
import { meetingWhatsapp } from "@/lib/reports";
import { longDateTime } from "@/lib/time";
import { fmtDate } from "@/components/ui";
import { CopyButton, PhotoInput } from "@/components/client";
import { MeetingForm } from "@/components/meeting-form";
import { Photos, attachmentsFor } from "@/components/photos";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string; mid: string }>; searchParams: Promise<{ diffuse?: string }> }) {
  const { id, mid } = await params;
  const { diffuse } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  const [m] = loaded ? await db.select().from(meetings).where(and(eq(meetings.id, mid), eq(meetings.projectId, id))).limit(1) : [];
  if (!loaded || !m) notFound();
  const manage = canManageMeetings(user, loaded.ctx);
  const [t, tm, tc] = await Promise.all([getTranslations("meeting"), getTranslations("meetingType"), getTranslations("common")]);
  const [parts, actions, ls, orgs, siteOrgs, people, wa, photos] = await Promise.all([
    db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, mid)).orderBy(asc(meetingParticipants.name)),
    db.select().from(meetingActions).where(eq(meetingActions.meetingId, mid)),
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
    projectOrgs(id), manage ? projectPeople(id) : Promise.resolve([]), meetingWhatsapp(mid), attachmentsFor(id, "reunion"),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const minutes = (m.minutes ?? {}) as { general?: string; points?: { lotId: string; text: string }[] };
  const pointOf = new Map((minutes.points ?? []).map((p) => [p.lotId, p.text]));
  const TONE = { planifiee: "bg-info-soft text-info", tenue: "bg-ok-soft text-ok", annulee: "bg-sunk text-muted" } as const;
  const withEmail = parts.filter((p) => p.email).length;
  const externals = parts.filter((p) => !p.userId).map((p) => (p.email ? `${p.name} <${p.email}>` : p.name)).join("\n");

  return (
    <div className="space-y-4">
      <Link href={`/sites/${id}/reunions`} className="text-[13px] text-muted hover:text-ink">← {t("all")}</Link>
      {diffuse && <p className="rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{t("minutesSent", { n: Number(diffuse) })}</p>}
      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{m.title}</h2>
          <span className="pill bg-sunk text-muted">{tm(m.type)}</span>
          <span className={`pill ${TONE[m.status]}`}>{t(`st_${m.status}`)}</span>
        </div>
        <div className="mt-1 text-sm">{longDateTime(m.startsAt)} · {m.durationMin} min{m.location ? ` · ${m.location}` : ""}</div>
        {m.agenda && <p className="mt-2 text-sm whitespace-pre-line text-muted">{m.agenda}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn btn-sm" href={`/sites/${id}/reunions/${mid}/compte-rendu.pdf`} target="_blank" rel="noopener">{t("pdf")}</a>
          <CopyButton text={wa} label={t("copyWhatsapp")} doneLabel={tc("copied")} />
          {manage && m.status !== "annulee" && (
            <form action={sendMinutes}><input type="hidden" name="meetingId" value={mid} /><button className="btn btn-sm" disabled={!withEmail}>{t("sendMinutes", { n: withEmail })}</button></form>
          )}
        </div>
        {manage && m.status === "planifiee" && (
          <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{t("editOrCancel")}</summary>
            <div className="mt-3"><MeetingForm projectId={id} people={people} meeting={m} selected={parts.flatMap((p) => (p.userId ? [p.userId] : []))} externals={externals} /></div>
            <form action={cancelMeeting} className="mt-2"><input type="hidden" name="meetingId" value={mid} /><button className="btn btn-sm text-crit">{t("cancel")}</button></form>
            <p className="mt-2 text-[13px] text-muted">{t("moveHint")}</p>
          </details>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
        <form action={saveMinutes} className="card space-y-4 p-4">
          <input type="hidden" name="meetingId" value={mid} />
          <h3 className="font-bold">{t("minutes")}</h3>
          <div>
            <div className="label">{t("attendance")}</div>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {parts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1"><b className="font-medium">{p.name}</b>{p.orgId && <span className="text-muted"> · {orgName.get(p.orgId)}</span>}{!p.email && <span className="text-warn"> · {t("noEmail")}</span>}</span>
                  {manage ? (
                    <select className="field !w-auto !py-1 text-sm" name={`att_${p.id}`} defaultValue={p.attendance} aria-label={t("attendance")}>{ATTENDANCE.map((a) => <option key={a} value={a}>{t(`att_${a}`)}</option>)}</select>
                  ) : <span className="pill bg-sunk text-muted">{t(`att_${p.attendance}`)}</span>}
                </li>
              ))}
              {!parts.length && <li className="px-3 py-3 text-sm text-muted">{t("noParticipants")}</li>}
            </ul>
          </div>
          <div><label className="label">{t("general")}</label>
            {manage ? <textarea className="field min-h-28" name="general" defaultValue={minutes.general ?? ""} placeholder={t("generalPlaceholder")} /> : <p className="text-sm whitespace-pre-line">{minutes.general || "—"}</p>}</div>
          <div>
            <div className="label">{t("perLot")}</div>
            <div className="space-y-2">
              {ls.map((l) => {
                const text = pointOf.get(l.id) ?? "";
                if (!manage) return text ? <div key={l.id}><b className="text-sm">{l.name}</b><p className="text-sm whitespace-pre-line">{text}</p></div> : null;
                return (
                  <details key={l.id} open={!!text} className="rounded-lg border border-line">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{l.name}{l.contractorOrgId && <span className="font-normal text-muted"> · {orgName.get(l.contractorOrgId)}</span>}</summary>
                    <textarea className="field min-h-20 rounded-t-none border-x-0 border-b-0" name={`lot_${l.id}`} defaultValue={text} />
                  </details>
                );
              })}
            </div>
          </div>
          <Photos items={photos.get(mid)} />
          {manage && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="held" defaultChecked={m.status === "tenue"} /> {t("held")}</label>
                <PhotoInput label={t("photos")} busyLabel={tc("compressing")} />
              </div>
              <button className="btn btn-primary">{t("saveMinutes")}</button>
            </div>
          )}
        </form>

        <section className="card">
          <h3 className="border-b border-line px-4 py-3 font-bold">{t("actions")} <span className="num font-normal text-muted">({actions.length})</span></h3>
          {actions.map((a) => (
            <div key={a.id} className="flex items-start gap-2.5 border-b border-line px-4 py-2.5">
              {manage && <form action={toggleMeetingAction}><input type="hidden" name="actionId" value={a.id} /><button className={`mt-0.5 grid size-5 place-items-center rounded border text-xs ${a.done ? "border-ok bg-ok text-white" : "border-muted"}`} aria-label={t("markDone")}>{a.done ? "✓" : ""}</button></form>}
              <div className={`min-w-0 flex-1 text-sm ${a.done ? "text-muted line-through" : ""}`}>
                {a.text}
                <div className="text-[13px] text-muted">{(a.ownerOrgId ? orgName.get(a.ownerOrgId) : a.ownerName) ?? "—"}{a.dueDate && <> · <span className="num">{fmtDate(a.dueDate)}</span></>}</div>
              </div>
              {manage && <form action={toggleMeetingAction}><input type="hidden" name="actionId" value={a.id} /><input type="hidden" name="delete" value="1" /><button className="text-muted hover:text-crit" aria-label={tc("delete")}>×</button></form>}
            </div>
          ))}
          {manage && (
            <form action={saveMeetingAction} className="space-y-2 p-4">
              <input type="hidden" name="meetingId" value={mid} />
              <textarea className="field min-h-16" name="text" placeholder={t("actionPlaceholder")} required minLength={2} />
              <div className="grid grid-cols-2 gap-2">
                <select className="field" name="ownerOrgId" defaultValue="" aria-label={t("owner")}><option value="">{t("owner")}…</option>{siteOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                <input className="field" type="date" name="dueDate" aria-label={t("due")} />
              </div>
              <input className="field" name="ownerName" placeholder={t("ownerName")} />
              <button className="btn btn-sm btn-primary w-full">+ {t("addAction")}</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
