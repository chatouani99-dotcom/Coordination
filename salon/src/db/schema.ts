import { sql } from "drizzle-orm";
import { mysqlTable, varchar, text, boolean, int, date, datetime, mysqlEnum, index, json } from "drizzle-orm/mysql-core";

const id = (name = "id") => varchar(name, { length: 36 });
const now = () => datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`);

export const ROLES = ["owner", "manager", "cashier", "master"] as const;
export const LOCALES = ["fr", "en", "ru"] as const;
export const APPT_STATUS = ["booked", "arrived", "done", "noshow", "cancelled", "pending"] as const;
export const PAY_METHODS = ["cash", "card", "transfer", "voucher", "package", "points"] as const;
/** Money actually received at the desk; the others spend something the client already paid for or earned. */
// A ticket is a normal sale, a service offered by the salon (the client pays nothing), or the team/family rate
// (the person pays about the master's share). In the last two the master is paid on the normal price.
// "master": offered by the master (she gives up her part, the salon is paid its own); "free": nobody is paid.
export const TICKET_KINDS = ["normal", "gift", "staff", "master", "free"] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];
export const MONEY_METHODS = ["cash", "card", "transfer"] as const;
export const CURRENCIES = ["EUR", "USD", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const LINE_KINDS = ["service", "product", "voucher", "package"] as const;
export type LineKind = (typeof LINE_KINDS)[number];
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
  // Loyalty balance; every change is also written to loyalty_moves.
  points: int("points").notNull().default(0),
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
  // "online": booked by the client herself on the public page. Online bookings have no staff author.
  source: mysqlEnum("source", ["desk", "online"]).notNull().default("desk"),
  remindedAt: datetime("reminded_at"),
  createdBy: id("created_by").references(() => staff.id),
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
  // Foreign notes at closing, per currency, in cents of that currency: { EUR: { expected, counted } }.
  foreign: json("foreign").$type<Record<string, { expected: number; counted: number }>>(),
  note: varchar("note", { length: 500 }),
});

export const cashMovements = mysqlTable("cash_movements", {
  id: id().primaryKey(),
  sessionId: id("session_id").notNull().references(() => cashSessions.id),
  // Negative: money taken out of the drawer (expense). Positive: money added.
  amountCents: int("amount_cents").notNull(),
  reason: varchar("reason", { length: 200 }).notNull(),
  staffId: id("staff_id").notNull().references(() => staff.id),
  // A commission handed to a master from the drawer: who received it, and for which days of work.
  payeeId: id("payee_id").references(() => staff.id),
  payFrom: date("pay_from", { mode: "string" }),
  payTo: date("pay_to", { mode: "string" }),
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
  kind: mysqlEnum("kind", TICKET_KINDS).notNull().default("normal"),
  kindNote: varchar("kind_note", { length: 200 }),
  appointmentId: id("appointment_id"),
  cashSessionId: id("cash_session_id").references(() => cashSessions.id),
  pointsEarned: int("points_earned").notNull().default(0),
  // Chosen by the caisse screen for each ticket it builds: sending the same ticket twice (a retry after a lost
  // connection, a double tap) gives back the first one instead of charging again.
  clientKey: varchar("client_key", { length: 40 }).unique(),
  createdAt: now(),
}, (t) => [index("tickets_day").on(t.day)]);

export const ticketLines = mysqlTable("ticket_lines", {
  id: id().primaryKey(),
  ticketId: int("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  kind: mysqlEnum("kind", LINE_KINDS).notNull(),
  refId: id("ref_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  qty: int("qty").notNull().default(1),
  unitCents: int("unit_cents").notNull(),
  masterId: id("master_id").references(() => staff.id),
  // On an offered or team-rate ticket: what the master receives for this line, decided at the caisse.
  // Empty on a normal ticket, where she receives her percentage of what was paid.
  commissionCents: int("commission_cents"),
  // Set when the service is taken from a prepaid package: the line is then paid by "package".
  clientPackageId: id("client_package_id"),
}, (t) => [index("lines_ticket").on(t.ticketId)]);

export const payments = mysqlTable("payments", {
  id: id().primaryKey(),
  ticketId: int("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  method: mysqlEnum("method", PAY_METHODS).notNull(),
  amountCents: int("amount_cents").notNull(),
  voucherId: id("voucher_id"),
  // Cash handed over in a foreign currency: what was received (in cents of that currency), the salon's rate
  // that day (dirham centimes for one unit) and the change given back in dirhams. amountCents stays the part
  // of the ticket this payment covers, in dirhams, like any other payment.
  currency: varchar("currency", { length: 3 }),
  foreignCents: int("foreign_cents"),
  rateCents: int("rate_cents"),
  changeCents: int("change_cents"),
}, (t) => [index("pay_ticket").on(t.ticketId)]);

// A tip left by a client on a ticket, for one person of the team. It is not salon revenue: the salon holds it
// until it is handed over with her pay. `drawerCents` is what the tip put into the drawer in dirhams
// (the whole tip for dirham cash, less when foreign notes covered part of it, nothing for card or transfer).
export const tips = mysqlTable("tips", {
  id: id().primaryKey(),
  ticketId: int("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  staffId: id("staff_id").notNull().references(() => staff.id),
  amountCents: int("amount_cents").notNull(),
  method: mysqlEnum("method", MONEY_METHODS).notNull(),
  drawerCents: int("drawer_cents").notNull().default(0),
  createdAt: now(),
}, (t) => [index("tips_ticket").on(t.ticketId), index("tips_staff").on(t.staffId)]);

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

// ---------------------------------------------------------------- Settings, schedules, prepaid, loyalty
/** Everything the owners can change without a developer; defaults live in lib/settings.ts. */
export const settings = mysqlTable("settings", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: json("value").notNull(),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Attempt counters for sign-in and public forms, keyed by purpose and address. */
export const throttle = mysqlTable("throttle", {
  key: varchar("key", { length: 120 }).primaryKey(),
  count: int("count").notNull().default(0),
  windowStart: datetime("window_start").notNull(),
  lockedUntil: datetime("locked_until"),
});

/** A master's working hours for one weekday (0 = Sunday). No row for a weekday means a day off. */
export const staffHours = mysqlTable("staff_hours", {
  id: id().primaryKey(),
  staffId: id("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  weekday: int("weekday").notNull(),
  startMin: int("start_min").notNull(),
  endMin: int("end_min").notNull(),
}, (t) => [index("hours_staff").on(t.staffId)]);

/** Time a master cannot be booked: a weekly break (weekday set) or a one-off absence (day set). */
export const staffBreaks = mysqlTable("staff_breaks", {
  id: id().primaryKey(),
  staffId: id("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  weekday: int("weekday"),
  day: date("day", { mode: "string" }),
  startMin: int("start_min").notNull(),
  endMin: int("end_min").notNull(),
  label: varchar("label", { length: 80 }),
}, (t) => [index("breaks_staff").on(t.staffId)]);

export const vouchers = mysqlTable("vouchers", {
  id: id().primaryKey(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  initialCents: int("initial_cents").notNull(),
  balanceCents: int("balance_cents").notNull(),
  soldTicketId: int("sold_ticket_id"),
  note: varchar("note", { length: 120 }),
  expiresOn: date("expires_on", { mode: "string" }),
  createdAt: now(),
});

/** A prepaid package on the price list, e.g. "5 refills S". */
export const packages = mysqlTable("packages", {
  id: id().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  serviceId: id("service_id").notNull().references(() => services.id),
  sessions: int("sessions").notNull(),
  priceCents: int("price_cents").notNull(),
  validDays: int("valid_days").notNull().default(180),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
});

/** A package a client bought, with the sessions she has left. */
export const clientPackages = mysqlTable("client_packages", {
  id: id().primaryKey(),
  clientId: id("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  packageId: id("package_id"),
  name: varchar("name", { length: 120 }).notNull(),
  serviceId: id("service_id").notNull(),
  sessionsTotal: int("sessions_total").notNull(),
  sessionsLeft: int("sessions_left").notNull(),
  // What one session is worth (price / sessions): credited to the master when the session is used.
  unitValueCents: int("unit_value_cents").notNull(),
  soldTicketId: int("sold_ticket_id"),
  expiresOn: date("expires_on", { mode: "string" }),
  createdAt: now(),
}, (t) => [index("cp_client").on(t.clientId)]);

export const loyaltyMoves = mysqlTable("loyalty_moves", {
  id: id().primaryKey(),
  clientId: id("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  delta: int("delta").notNull(),
  ticketId: int("ticket_id"),
  reason: varchar("reason", { length: 40 }).notNull(),
  createdAt: now(),
}, (t) => [index("loyalty_client").on(t.clientId)]);

/** Unexpected failures, kept so they can be read from Settings instead of the hosting panel. */
export const errorLog = mysqlTable("error_log", {
  id: id().primaryKey(),
  place: varchar("place", { length: 80 }).notNull(),
  message: varchar("message", { length: 600 }).notNull(),
  detail: text("detail"),
  staffId: id("staff_id"),
  createdAt: now(),
});
