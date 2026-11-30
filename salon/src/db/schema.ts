import { sql } from "drizzle-orm";
import { mysqlTable, varchar, text, boolean, int, date, datetime, mysqlEnum, index, json } from "drizzle-orm/mysql-core";

const id = (name = "id") => varchar(name, { length: 36 });
const now = () => datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`);

export const ROLES = ["owner", "manager", "cashier", "master"] as const;
export const LOCALES = ["fr", "en", "ru"] as const;
export const APPT_STATUS = ["booked", "arrived", "done", "noshow", "cancelled"] as const;
export const PAY_METHODS = ["cash", "card", "transfer"] as const;
export const MOVE_REASONS = ["sale", "receive", "adjust", "use", "void"] as const;
export type Role = (typeof ROLES)[number];
export type Locale = (typeof LOCALES)[number];
export type ApptStatus = (typeof APPT_STATUS)[number];
export type PayMethod = (typeof PAY_METHODS)[number];
/** Service snapshot stored on an appointment: the price list can change without rewriting bookings. */
export type ApptItem = { serviceId: string; name: string; priceCents: number; durationMin: number };

export const staff = mysqlTable("staff", {
  id: id().primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  role: mysqlEnum("role", ROLES).notNull(),
  pinHash: varchar("pin_hash", { length: 255 }),
  locale: mysqlEnum("locale", LOCALES).notNull().default("fr"),
  color: varchar("color", { length: 9 }).notNull().default("#b0476a"),
  commissionPct: int("commission_pct").notNull().default(0),
  active: boolean("active").notNull().default(true),
  failedPins: int("failed_pins").notNull().default(0),
  lockedUntil: datetime("locked_until"),
  createdAt: now(),
});

export const sessions = mysqlTable("sessions", {
  tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
  staffId: id("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  expiresAt: datetime("expires_at").notNull(),
  createdAt: now(),
});

export const services = mysqlTable("services", {
  id: id().primaryKey(),
  category: varchar("category", { length: 80 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  priceCents: int("price_cents").notNull(),
  // "from" prices (nail art, XL sets): the desk sets the final price on the ticket.
  variablePrice: boolean("variable_price").notNull().default(false),
  durationMin: int("duration_min").notNull().default(60),
  sort: int("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
});

export const clients = mysqlTable("clients", {
  id: id().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  notes: text("notes"),
  createdAt: now(),
}, (t) => [index("clients_phone").on(t.phone)]);

export const appointments = mysqlTable("appointments", {
  id: id().primaryKey(),
  // Salon-local calendar day and minutes from midnight: no time-zone arithmetic anywhere.
  day: date("day", { mode: "string" }).notNull(),
  startMin: int("start_min").notNull(),
  durationMin: int("duration_min").notNull(),
  masterId: id("master_id").notNull().references(() => staff.id),
  clientId: id("client_id").references(() => clients.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 120 }).notNull(),
  clientPhone: varchar("client_phone", { length: 40 }),
  items: json("items").$type<ApptItem[]>().notNull(),
  status: mysqlEnum("status", APPT_STATUS).notNull().default("booked"),
  note: varchar("note", { length: 500 }),
  ticketId: int("ticket_id"),
  createdBy: id("created_by").notNull().references(() => staff.id),
  createdAt: now(),
}, (t) => [index("appt_day").on(t.day, t.masterId)]);

export const cashSessions = mysqlTable("cash_sessions", {
  id: id().primaryKey(),
  day: date("day", { mode: "string" }).notNull(),
  openedBy: id("opened_by").notNull().references(() => staff.id),
  openedAt: datetime("opened_at").notNull(),
  floatCents: int("float_cents").notNull(),
  closedBy: id("closed_by").references(() => staff.id),
  closedAt: datetime("closed_at"),
  expectedCents: int("expected_cents"),
  countedCents: int("counted_cents"),
  note: varchar("note", { length: 500 }),
});

export const cashMovements = mysqlTable("cash_movements", {
  id: id().primaryKey(),
  sessionId: id("session_id").notNull().references(() => cashSessions.id),
  // Negative: money taken out of the drawer (expense). Positive: money added.
  amountCents: int("amount_cents").notNull(),
  reason: varchar("reason", { length: 200 }).notNull(),
  staffId: id("staff_id").notNull().references(() => staff.id),
  createdAt: now(),
});

export const tickets = mysqlTable("tickets", {
  id: int("id").autoincrement().primaryKey(),
  day: date("day", { mode: "string" }).notNull(),
  cashierId: id("cashier_id").notNull().references(() => staff.id),
  clientId: id("client_id").references(() => clients.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 120 }),
  subtotalCents: int("subtotal_cents").notNull(),
  discountCents: int("discount_cents").notNull().default(0),
  totalCents: int("total_cents").notNull(),
  status: mysqlEnum("status", ["paid", "void"]).notNull().default("paid"),
  voidedBy: id("voided_by").references(() => staff.id),
  voidReason: varchar("void_reason", { length: 200 }),
  discountApprovedBy: id("discount_approved_by").references(() => staff.id),
  appointmentId: id("appointment_id"),
  cashSessionId: id("cash_session_id").references(() => cashSessions.id),
  createdAt: now(),
}, (t) => [index("tickets_day").on(t.day)]);

export const ticketLines = mysqlTable("ticket_lines", {
  id: id().primaryKey(),
  ticketId: int("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  kind: mysqlEnum("kind", ["service", "product"]).notNull(),
  refId: id("ref_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  qty: int("qty").notNull().default(1),
  unitCents: int("unit_cents").notNull(),
  masterId: id("master_id").references(() => staff.id),
}, (t) => [index("lines_ticket").on(t.ticketId)]);

export const payments = mysqlTable("payments", {
  id: id().primaryKey(),
  ticketId: int("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  method: mysqlEnum("method", PAY_METHODS).notNull(),
  amountCents: int("amount_cents").notNull(),
}, (t) => [index("pay_ticket").on(t.ticketId)]);

export const products = mysqlTable("products", {
  id: id().primaryKey(),
  category: varchar("category", { length: 80 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  priceCents: int("price_cents").notNull(),
  // Never set directly: changes go through stock_movements in the same transaction.
  qty: int("qty").notNull().default(0),
  lowAt: int("low_at").notNull().default(2),
  forSale: boolean("for_sale").notNull().default(true),
  demo: boolean("demo").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
});

export const stockMovements = mysqlTable("stock_movements", {
  id: id().primaryKey(),
  productId: id("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  delta: int("delta").notNull(),
  reason: mysqlEnum("reason", MOVE_REASONS).notNull(),
  ticketId: int("ticket_id"),
  staffId: id("staff_id").notNull().references(() => staff.id),
  note: varchar("note", { length: 200 }),
  createdAt: now(),
}, (t) => [index("moves_product").on(t.productId)]);

export const auditLog = mysqlTable("audit_log", {
  id: id().primaryKey(),
  staffId: id("staff_id"),
  action: varchar("action", { length: 60 }).notNull(),
  entity: varchar("entity", { length: 40 }).notNull(),
  entityId: varchar("entity_id", { length: 40 }).notNull(),
  data: json("data"),
  createdAt: now(),
});
