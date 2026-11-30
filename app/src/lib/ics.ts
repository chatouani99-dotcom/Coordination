// Invitation au format iCalendar : s'ajoute à Google Agenda, Outlook et au calendrier du téléphone.
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Les lignes de plus de 75 octets sont repliées, comme l'exige le format. */
const fold = (line: string) => line.replace(/(.{1,73})(?=.)/g, "$1\r\n ");

export function meetingIcs(m: {
  id: string; title: string; startsAt: Date; durationMin: number; location?: string | null; description?: string | null;
  cancelled?: boolean; sequence?: number;
}): string {
  const end = new Date(m.startsAt.getTime() + m.durationMin * 60000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CHATTAL//Project Control//FR", "CALSCALE:GREGORIAN",
    `METHOD:${m.cancelled ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT",
    `UID:${m.id}@chattal-project-control`, `DTSTAMP:${stamp(new Date())}`, `SEQUENCE:${m.sequence ?? 0}`,
    `DTSTART:${stamp(m.startsAt)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(m.title)}`,
    ...(m.location ? [`LOCATION:${esc(m.location)}`] : []),
    ...(m.description ? [`DESCRIPTION:${esc(m.description)}`] : []),
    `STATUS:${m.cancelled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}
