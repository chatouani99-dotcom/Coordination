import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { toggleMeetingAction } from "@/app/actions-site";
import { db } from "@/db";
import { meetingActions, meetingParticipants, meetings, organizations } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { projectPeople } from "@/lib/audience";
import { canManageMeetings } from "@/lib/policy";
import { today } from "@/lib/progress";
import { longDateTime } from "@/lib/time";
import { fmtDate } from "@/components/ui";
import { MeetingForm } from "@/components/meeting-form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const manage = canManageMeetings(user, loaded.ctx);
  const [t, tm] = await Promise.all([getTranslations("meeting"), getTranslations("meetingType")]);
  const [ms, parts, actions, orgs, people] = await Promise.all([
    db.select().from(meetings).where(eq(meetings.projectId, id)).orderBy(asc(meetings.startsAt)),
    db.select({ meetingId: meetingParticipants.meetingId }).from(meetingParticipants).innerJoin(meetings, eq(meetings.id, meetingParticipants.meetingId)).where(eq(meetings.projectId, id)),
    db.select().from(meetingActions).where(and(eq(meetingActions.projectId, id), eq(meetingActions.done, false))).orderBy(asc(meetingActions.dueDate)),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations),
    manage ? projectPeople(id) : Promise.resolve([]),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const now = Date.now(), on = today();
  const upcoming = ms.filter((m) => m.status === "planifiee" && m.startsAt.getTime() + m.durationMin * 60000 >= now);
  const past = ms.filter((m) => !upcoming.includes(m)).reverse();
  const TONE = { planifiee: "bg-info-soft text-info", tenue: "bg-ok-soft text-ok", annulee: "bg-sunk text-muted" } as const;

  const Row = ({ m }: { m: (typeof ms)[number] }) => (
    <Link href={`/sites/${id}/reunions/${m.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-0 hover:bg-sunk/50">
      <div className="min-w-0 flex-1">
        <b className={`block text-sm ${m.status === "annulee" ? "text-muted line-through" : ""}`}>{m.title}</b>
        <span className="block text-[13px] text-muted">{longDateTime(m.startsAt)}{m.location ? ` · ${m.location}` : ""} · {t("nParticipants", { n: parts.filter((p) => p.meetingId === m.id).length })}</span>
      </div>
      <span className="pill bg-sunk text-muted">{tm(m.type)}</span>
      <span className={`pill ${TONE[m.status]}`}>{t(`st_${m.status}`)}</span>
    </Link>
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        {manage && (
          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand">+ {t("new")}</summary>
            <div className="mt-3"><MeetingForm projectId={id} people={people} /></div>
          </details>
        )}
        <section className="card">
          <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold">{t("upcoming")} <span className="num font-normal text-muted">({upcoming.length})</span></h2>
          {upcoming.length ? upcoming.map((m) => <Row key={m.id} m={m} />) : <p className="px-4 py-6 text-center text-sm text-muted">{t("noUpcoming")}</p>}
        </section>
        {past.length > 0 && (
          <section className="card">
            <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold">{t("past")} <span className="num font-normal text-muted">({past.length})</span></h2>
            {past.map((m) => <Row key={m.id} m={m} />)}
          </section>
        )}
      </div>
      <section className="card">
        <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold">{t("openActions")} <span className="num font-normal text-muted">({actions.length})</span></h2>
        {actions.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">{t("noActions")}</p>}
        {actions.map((a) => {
          const late = !!a.dueDate && a.dueDate < on;
          return (
            <div key={a.id} className="flex items-start gap-2.5 border-b border-line px-4 py-2.5 last:border-0">
              {manage && <form action={toggleMeetingAction}><input type="hidden" name="actionId" value={a.id} /><button className="mt-0.5 grid size-5 place-items-center rounded border border-muted text-xs hover:border-ok hover:bg-ok-soft" aria-label={t("markDone")} title={t("markDone")} /></form>}
              <div className="min-w-0 flex-1 text-sm">
                {a.text}
                <div className="text-[13px] text-muted">{(a.ownerOrgId ? orgName.get(a.ownerOrgId) : a.ownerName) ?? "—"}{a.dueDate && <> · <span className={`num ${late ? "font-semibold text-crit" : ""}`}>{fmtDate(a.dueDate)}</span></>}</div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
