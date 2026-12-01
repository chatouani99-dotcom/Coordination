import "server-only";
import { randomInt } from "node:crypto";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { products, services, staff, stockMovements, type Locale, type Role } from "@/db/schema";
import { hashPassword, newId } from "./crypto";

const TEAM: { name: string; role: Role; locale: Locale; color: string }[] = [
  { name: "Bachir", role: "owner", locale: "fr", color: "#5b3a4a" },
  { name: "Meryem", role: "manager", locale: "fr", color: "#8a2f52" },
  { name: "Samia", role: "manager", locale: "fr", color: "#3f6f73" },
  { name: "Wissal", role: "cashier", locale: "fr", color: "#a8687e" },
  { name: "Lisa", role: "master", locale: "ru", color: "#c2587c" },
  { name: "Anastasia", role: "master", locale: "ru", color: "#7a5aa6" },
];

// Price list "NAILS" as printed (MAD). Durations are estimates, editable in Services.
const S = (category: string, name: string, mad: number, durationMin: number, variablePrice = false) => ({ category, name, mad, durationMin, variablePrice });
const SERVICES = [
  S("Gel extensions", "Full set S (0-3)", 550, 120), S("Gel extensions", "Full set M (4-5)", 650, 150),
  S("Gel extensions", "Full set L (6-7)", 750, 180, true), S("Gel extensions", "Full set XL (8+)", 1000, 210, true),
  S("Gel refills", "Refill S (0-3)", 400, 90), S("Gel refills", "Refill M (4-5)", 500, 105),
  S("Gel refills", "Refill L (6-7)", 600, 120), S("Gel refills", "Refill XL (8+)", 600, 135),
  S("Russian manicure & pedicure", "Russian Manicure without Gel Polish", 200, 60),
  S("Russian manicure & pedicure", "Russian Manicure with Gel Polish", 400, 90),
  S("Russian manicure & pedicure", "Russian Pedicure without Gel Polish", 300, 75),
  S("Russian manicure & pedicure", "Russian Pedicure with Gel Polish", 400, 90),
  S("Nail art & add-ons", "Nail Art (per nail)", 10, 5, true), S("Nail art & add-ons", "French Tips", 100, 20),
  S("Nail art & add-ons", "Baby Boomer", 100, 20), S("Nail art & add-ons", "Chrome Finish", 100, 15),
  S("Nail art & add-ons", "Cat Eye Effect", 50, 10), S("Nail art & add-ons", "Nail Repair", 50, 10),
  S("Nail removal", "Removal of Our Work", 50, 20), S("Nail removal", "Removal of External Work", 100, 30),
];

// Placeholder stock so the screens are not empty; marked "demo" and removable in one tap.
const P = (category: string, name: string, mad: number, qty: number, forSale = true) => ({ category, name, mad, qty, forSale });
const DEMO_PRODUCTS = [
  P("Retail", "Cuticle oil 15 ml", 80, 12), P("Retail", "Hand cream 50 ml", 120, 8), P("Retail", "Nail file 180/240", 30, 20),
  P("Retail", "Press-on nails set", 150, 6), P("Retail", "Foot care cream 75 ml", 140, 5),
  P("Gel polish", "Gel polish — Nude 01", 0, 4, false), P("Gel polish", "Gel polish — Milky white 02", 0, 3, false),
  P("Gel polish", "Gel polish — Classic red 10", 0, 5, false), P("Gel polish", "Gel polish — Bordeaux 14", 0, 2, false),
  P("Gel polish", "Base coat 15 ml", 0, 4, false), P("Gel polish", "Top coat 15 ml", 0, 4, false),
  P("Consumables", "Soft gel tips box (S-XL)", 0, 6, false), P("Consumables", "Builder gel 50 ml", 0, 3, false),
  P("Consumables", "Chrome powder", 0, 2, false), P("Consumables", "Nail forms roll (500)", 0, 2, false),
];

/** First start only: team with random PINs (returned once), the printed price list, demo stock. */
export async function seedInitial(): Promise<{ created: boolean; pins: Record<string, string> }> {
  const [{ n }] = await db.select({ n: count() }).from(staff);
  if (n > 0) return { created: false, pins: {} };
  const pins: Record<string, string> = {};
  const ownerId = newId();
  for (const [i, t] of TEAM.entries()) {
    // Admin accounts get a 6-digit PIN, the others 4.
    const digits = t.role === "owner" || t.role === "manager" ? 6 : 4;
    const pin = String(randomInt(0, 10 ** digits)).padStart(digits, "0");
    pins[t.name] = pin;
    await db.insert(staff).values({ id: i === 0 ? ownerId : newId(), ...t, pinHash: await hashPassword(pin) });
  }
  await db.insert(services).values(SERVICES.map((s, i) => ({
    id: newId(), category: s.category, name: s.name, priceCents: s.mad * 100, durationMin: s.durationMin, variablePrice: s.variablePrice, sort: i,
  })));
  for (const p of DEMO_PRODUCTS) {
    const id = newId();
    await db.insert(products).values({ id, category: p.category, name: p.name, priceCents: p.mad * 100, qty: p.qty, forSale: p.forSale, demo: true });
    await db.insert(stockMovements).values({ id: newId(), productId: id, delta: p.qty, reason: "receive", staffId: ownerId, note: "Demo" });
  }
  return { created: true, pins };
}
