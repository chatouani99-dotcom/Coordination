import { timingSafeEqual } from "node:crypto";
import { runMigrations } from "@/db/migrate";
import { seedInitial } from "@/lib/seed";

export const dynamic = "force-dynamic";

/**
 * First start and updates: applies pending migrations, and on an empty database creates the team,
 * the price list and demo stock. The starting PINs are returned once, here, and never again.
 */
export async function GET(req: Request) {
  const secret = process.env.SETUP_SECRET ?? "";
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Refused", { status: 401 });
  const migrations = await runMigrations();
  const seed = await seedInitial();
  return Response.json({ migrations, seeded: seed.created, pins: seed.pins });
}
