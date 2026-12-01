import type { MONEY_METHODS, Role } from "@/db/schema";
type PayMethod = (typeof MONEY_METHODS)[number];

/** Payment methods the salon takes today. Add "card" or "transfer" here when they are accepted: the caisse and the day report follow. */
export const ACCEPTED_METHODS: PayMethod[] = ["cash"];

export const isAdmin = (r: Role) => r === "owner" || r === "manager";
/** Desk staff: books for everyone, takes payment. */
export const isDesk = (r: Role) => isAdmin(r) || r === "cashier";
/** A cashier may discount up to this share of the subtotal alone; above it an admin PIN is required. */
export const CASHIER_DISCOUNT_PCT = 10;
export const discountNeedsApproval = (r: Role, subtotalCents: number, discountCents: number) =>
  !isAdmin(r) && discountCents * 100 > subtotalCents * CASHIER_DISCOUNT_PCT;
/** Appointments overlap when their intervals intersect; touching ends do not count. */
export const overlaps = (aStart: number, aDur: number, bStart: number, bDur: number) => aStart < bStart + bDur && bStart < aStart + aDur;
