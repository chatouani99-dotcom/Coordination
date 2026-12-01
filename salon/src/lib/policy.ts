import type { Role } from "@/db/schema";

export const isAdmin = (r: Role) => r === "owner" || r === "manager";
/** Desk staff: books for everyone, takes payment. */
export const isDesk = (r: Role) => isAdmin(r) || r === "cashier";
/** Appointments overlap when their intervals intersect; touching ends do not count. */
export const overlaps = (aStart: number, aDur: number, bStart: number, bDur: number) => aStart < bStart + bDur && bStart < aStart + aDur;
