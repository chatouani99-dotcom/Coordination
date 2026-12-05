import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { cashMovements, cashSessions, payments, tickets, tips } from "@/db/schema";

export async function openSession() {
  const [s] = await db.select().from(cashSessions).where(isNull(cashSessions.closedAt)).limit(1);
  return s ?? null;
}
/**
 * What the drawer should hold. Dirhams: float + cash sales + tips left in cash + money added − money taken out.
 * A sale paid with foreign notes puts those notes in the drawer and takes the change out of the dirhams,
 * so foreign currencies are counted apart, each in its own unit.
 */
export async function expectedCash(session: { id: string; floatCents: number }) {
  const rows = await db.select({ amount: payments.amountCents, currency: payments.currency, foreign: payments.foreignCents, change: payments.changeCents }).from(payments)
    .innerJoin(tickets, eq(tickets.id, payments.ticketId))
    .where(and(eq(tickets.cashSessionId, session.id), eq(tickets.status, "paid"), eq(payments.method, "cash")));
  const [moves] = await db.select({ n: sql<string>`coalesce(sum(${cashMovements.amountCents}),0)` }).from(cashMovements)
    .where(eq(cashMovements.sessionId, session.id));
  let cashSales = 0;
  const foreign: Record<string, number> = {};
  for (const r of rows) {
    if (r.currency) { cashSales -= r.change ?? 0; foreign[r.currency] = (foreign[r.currency] ?? 0) + (r.foreign ?? 0); }
    else cashSales += r.amount;
  }
  const movements = Number(moves.n);
  // Tips left in cash wait in the drawer until they are handed over with the pay.
  const [tp] = await db.select({ n: sql<string>`coalesce(sum(${tips.drawerCents}),0)` }).from(tips).innerJoin(tickets, eq(tickets.id, tips.ticketId))
    .where(and(eq(tickets.cashSessionId, session.id), eq(tickets.status, "paid")));
  const cashTips = Number(tp.n);
  return { cashSales, cashTips, movements, expected: session.floatCents + cashSales + cashTips + movements, foreign };
}
