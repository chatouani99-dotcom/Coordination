// How a ticket's amounts are read everywhere (day report, dashboard, pay sheet), so every screen agrees.
export type LineLike = { id: string; ticketId: number; kind: string; qty: number; unitCents: number; clientPackageId: string | null };
export type TicketLike = { id: number; discountCents: number };

/**
 * What a master's commission is counted on, line by line: what the client paid, except on a ticket offered by the salon
 * or at the team rate, where it is the normal price — the master did the work and is paid for it.
 */
export function commissionBase(tickets: { id: number; kind: string }[], lines: LineLike[], nets: Map<string, number>): Map<string, number> {
  const special = new Set(tickets.filter((t) => t.kind !== "normal").map((t) => t.id));
  return new Map(lines.map((l) => [l.id, special.has(l.ticketId) ? l.qty * l.unitCents : nets.get(l.id) ?? 0]));
}

/** Lines that are the salon's work or goods. Vouchers and packages sold are money received in advance, not revenue yet. */
export const isRevenue = (l: { kind: string }) => l.kind === "service" || l.kind === "product";
/** A discount applies to what is paid now: not to prepaid sales, and not to a session already paid through a package. */
export const isDiscountable = (l: { kind: string; clientPackageId: string | null }) => isRevenue(l) && !l.clientPackageId;

/**
 * What each line really brought in, after sharing the ticket's discount between the discountable lines in proportion.
 * The last discountable line takes the rounding so the parts always add up to the ticket.
 */
/** A master's commission over a set of her lines: her percentage of the base, except where the caisse set the amount. */
export function masterCommission(lines: { id: string; commissionCents: number | null }[], bases: Map<string, number>, pct: number): number {
  const open = lines.filter((l) => l.commissionCents === null).reduce((n, l) => n + (bases.get(l.id) ?? 0), 0);
  return Math.round((open * pct) / 100) + lines.reduce((n, l) => n + (l.commissionCents ?? 0), 0);
}

export function netByLine(tickets: TicketLike[], lines: LineLike[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tickets) {
    const mine = lines.filter((l) => l.ticketId === t.id);
    const base = mine.filter(isDiscountable);
    const baseTotal = base.reduce((n, l) => n + l.qty * l.unitCents, 0);
    let left = Math.min(t.discountCents, baseTotal);
    base.forEach((l, i) => {
      const gross = l.qty * l.unitCents;
      const share = i === base.length - 1 ? left : baseTotal ? Math.round((t.discountCents * gross) / baseTotal) : 0;
      left -= share;
      out.set(l.id, gross - share);
    });
    for (const l of mine) if (!out.has(l.id)) out.set(l.id, l.qty * l.unitCents);
  }
  return out;
}

/** Points earned on a ticket: on the revenue paid with money or a voucher, not on points spent or package sessions. */
export function pointsFor(earningCents: number, pointsPer10Mad: number): number {
  return Math.max(0, Math.floor((earningCents / 1000) * pointsPer10Mad));
}

export const CURRENCY_SIGN: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };
/**
 * A client pays cash in a foreign currency. `foreignCents` is what she hands over, `rateCents` the salon's rate
 * (dirham centimes for one unit), `dueCents` the cash still to pay on the ticket.
 * The notes are worth `value` dirhams; they cover `covers` of the ticket; `change` goes back in dirhams;
 * `stillDue` is what remains to be paid in dirhams when the notes are not enough.
 */
export function foreignTender(foreignCents: number, rateCents: number, dueCents: number) {
  const value = Math.round((foreignCents * rateCents) / 100);
  const covers = Math.min(value, dueCents);
  return { value, covers, change: value - covers, stillDue: dueCents - covers };
}
