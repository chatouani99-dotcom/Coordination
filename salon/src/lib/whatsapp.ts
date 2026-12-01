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

const frDate = (day: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}h${String(min % 60).padStart(2, "0")}`;

export const confirmText = (salon: string, name: string, day: string, startMin: number) =>
  `Bonjour ${name}, votre rendez-vous chez ${salon} est confirmé ${frDate(day)} à ${hm(startMin)}. À bientôt !`;
export const declineText = (salon: string, name: string, day: string, startMin: number) =>
  `Bonjour ${name}, nous sommes désolées : le créneau du ${frDate(day)} à ${hm(startMin)} chez ${salon} n'est plus disponible. Répondez-nous pour choisir un autre horaire.`;
export const reminderText = (salon: string, name: string, day: string, startMin: number) =>
  `Bonjour ${name}, petit rappel : votre rendez-vous chez ${salon} est ${frDate(day)} à ${hm(startMin)}. Répondez à ce message en cas d'empêchement.`;
