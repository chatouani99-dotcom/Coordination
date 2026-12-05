// One-tap WhatsApp messages: the app prepares the text, the person at the desk presses send in WhatsApp.
// (Sending without anyone pressing needs a WhatsApp Business API account; these links need nothing.)

/** A phone number as WhatsApp wants it: digits only, with the country code. Moroccan local numbers get 212. */
export function waNumber(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 9) return null;
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("0") && d.length === 10) return "212" + d.slice(1);
  if (d.length === 9 && /^[5-7]/.test(d)) return "212" + d;
  return d;
}
export const waLink = (phone: string | null | undefined, text: string) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null; };

// Messages to clients are in English: the salon's clients come from many countries.
const enDate = (day: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
const hm = (min: number) => { const h = Math.floor(min / 60); return `${h % 12 || 12}:${String(min % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const where = (mapUrl: string) => (mapUrl ? `\n\nThis is our location: ${mapUrl}` : "");

export const confirmText = (salon: string, name: string, day: string, startMin: number, mapUrl = "") =>
  `Hello ${name},\n\nThis is ${salon}. Your appointment is confirmed for ${enDate(day)} at ${hm(startMin)}.\n\nThank you, and we look forward to welcoming you! 🌸${where(mapUrl)}`;
export const declineText = (salon: string, name: string, day: string, startMin: number) =>
  `Hello ${name},\n\nThis is ${salon}. We are sorry: the time you asked for, ${enDate(day)} at ${hm(startMin)}, is no longer available.\n\nPlease reply to this message to choose another time. Thank you! 🌸`;
/** Sent the day before, to the appointments of the next day. */
export const reminderText = (salon: string, day: string, startMin: number, mapUrl = "") =>
  `Hello,\n\nThis is ${salon}. I’m reaching out regarding your appointment scheduled for ${enDate(day)} at ${hm(startMin)}.\n\nCould you please confirm your appointment?\n\nThank you, and we look forward to welcoming you! 🌸${where(mapUrl)}\nSee you tomorrow 😘`;
