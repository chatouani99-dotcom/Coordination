import { getTranslations } from "next-intl/server";
import { saveMeeting } from "@/app/actions-site";
import { MEETING_TYPES } from "@/db/schema";
import type { Person } from "@/lib/audience";
import { localDate, localTime } from "@/lib/time";

type M = { id: string; type: (typeof MEETING_TYPES)[number]; title: string; startsAt: Date; durationMin: number; location: string | null; agenda: string | null };

/** Formulaire de réunion : création ou modification. Les participants se cochent parmi les personnes du site. */
export async function MeetingForm({ projectId, people, meeting, selected = [], externals = "" }: {
  projectId: string; people: Person[]; meeting?: M; selected?: string[]; externals?: string;
}) {
  const [t, tm] = await Promise.all([getTranslations("meeting"), getTranslations("meetingType")]);
  const byOrg = new Map<string, Person[]>();
  for (const p of people) byOrg.set(p.orgName, [...(byOrg.get(p.orgName) ?? []), p]);
  return (
    <form action={saveMeeting} className="space-y-3">
      <input type="hidden" name="projectId" value={projectId} />
      {meeting && <input type="hidden" name="meetingId" value={meeting.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">{t("type")}</label>
          <select className="field" name="type" defaultValue={meeting?.type ?? "chantier"}>{MEETING_TYPES.map((x) => <option key={x} value={x}>{tm(x)}</option>)}</select></div>
        <div><label className="label">{t("title")}</label><input className="field" name="title" defaultValue={meeting?.title} placeholder={t("titlePlaceholder")} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 sm:col-span-1"><label className="label">{t("date")}</label><input className="field" type="date" name="date" defaultValue={meeting ? localDate(meeting.startsAt) : ""} required /></div>
        <div><label className="label">{t("time")}</label><input className="field" type="time" name="time" defaultValue={meeting ? localTime(meeting.startsAt) : "10:00"} required /></div>
        <div><label className="label">{t("duration")}</label><input className="field num" type="number" name="durationMin" min={15} max={600} step={15} defaultValue={meeting?.durationMin ?? 60} required /></div>
        <div className="col-span-2 sm:col-span-1"><label className="label">{t("location")}</label><input className="field" name="location" defaultValue={meeting?.location ?? ""} placeholder={t("locationPlaceholder")} /></div>
      </div>
      <div><label className="label">{t("agenda")}</label><textarea className="field min-h-20" name="agenda" defaultValue={meeting?.agenda ?? ""} /></div>
      <fieldset>
        <legend className="label">{t("participants")}</legend>
        <div className="grid gap-x-6 gap-y-2 rounded-lg border border-line p-3 sm:grid-cols-2">
          {[...byOrg.entries()].map(([org, list]) => (
            <div key={org}>
              <div className="eyebrow mb-0.5">{org}</div>
              {list.map((p) => (
                <label key={p.actor.userId} className="flex items-center gap-2 py-0.5 text-sm">
                  <input type="checkbox" name="userIds" value={p.actor.userId} defaultChecked={selected.includes(p.actor.userId)} /> {p.fullName}
                </label>
              ))}
            </div>
          ))}
          {!people.length && <p className="text-sm text-muted">{t("noPeople")}</p>}
        </div>
      </fieldset>
      <div><label className="label">{t("externals")}</label>
        <textarea className="field min-h-16" name="externals" defaultValue={externals} placeholder={t("externalsPlaceholder")} dir="ltr" />
        <p className="mt-1 text-[13px] text-muted">{t("externalsHint")}</p></div>
      <div className="flex justify-end"><button className="btn btn-primary">{meeting ? t("saveChanges") : t("schedule")}</button></div>
    </form>
  );
}
