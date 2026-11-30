import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { cashMovements, cashSessions, payments, tickets } from "@/db/schema";

export async function openSession() {
  const [s] = await db.select().from(cashSessions).where(isNull(cashSessions.closedAt)).limit(1);
  return s ?? null;
}
/** What the drawer should hold: float + cash sales of this session + money added − money taken out. */
export async function expectedCash(session: { id: string; floatCents: number }) {
  const [sales] = await db.select({ n: sql<string>`coalesce(sum(${payments.amountCents}),0)` }).from(payments)
    .innerJoin(tickets, eq(tickets.id, payments.ticketId))
    .where(and(eq(tickets.cashSessionId, session.id), eq(tickets.status, "paid"), eq(payments.method, "cash")));
  const [moves] = await db.select({ n: sql<string>`coalesce(sum(${cashMovements.amountCents}),0)` }).from(cashMovements)
    .where(eq(cashMovements.sessionId, session.id));
  const cashSales = Number(sales.n), movements = Number(moves.n);
  return { cashSales, movements, expected: session.floatCents + cashSales + movements };
}
