import type { Metadata } from "next";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services, staff } from "@/db/schema";
import { addDays, salonDay } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { hoursOn } from "@/lib/availability";
import { waLink } from "@/lib/whatsapp";
import { BookingFlow } from "./flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réserver — Velours de Moscou" };

/** The page clients open from Instagram or WhatsApp. It shows the price list and free times, nothing else. */
export default async function Reserver() {
  const s = await getSettings();
  const svc = s.booking.enabled ? await db.select({ id: services.id, category: services.category, name: services.name, priceCents: services.priceCents, durationMin: services.durationMin, variablePrice: services.variablePrice })
    .from(services).where(eq(services.active, true)).orderBy(asc(services.sort)) : [];
  const masters = s.booking.enabled ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.role, "master"), eq(staff.active, true))).orderBy(asc(staff.createdAt), asc(staff.name)) : [];
  const today = salonDay();
  const days = Array.from({ length: s.booking.daysAhead + 1 }, (_, i) => addDays(today, i)).filter((d) => !hoursOn(d, s.hours, s.openDays).closed);
  return (
    <main className="mx-auto max-w-xl px-4 pt-8 pb-16">
      <header className="mb-6 text-center">
        <div className="font-display text-3xl tracking-wide text-brand">{s.salon.name}</div>
        <div className="eyebrow mt-1">{s.salon.tagline}</div>
        {s.salon.address && <p className="mt-2 text-sm text-muted">{s.salon.address}</p>}
      </header>
      <BookingFlow open={s.booking.enabled} needsConfirmation={s.booking.needsConfirmation} services={svc} masters={masters} days={days}
        salon={{ name: s.salon.name, phone: s.salon.phone, whatsapp: waLink(s.salon.whatsapp || s.salon.phone, "Bonjour, je viens de réserver en ligne.") }} />
    </main>
  );
}
