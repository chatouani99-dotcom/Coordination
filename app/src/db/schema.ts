import { sql } from "drizzle-orm";
import {
  mysqlTable, varchar, text, boolean, int, bigint, date, datetime, decimal, mysqlEnum, primaryKey, index, uniqueIndex, json,
} from "drizzle-orm/mysql-core";

const id = (name = "id") => varchar(name, { length: 36 });
const now = () => datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`);

// Listes fermées, réutilisées par le code applicatif (policy, formulaires, traductions).
export const ORG_TYPES = ["chattal", "client", "entreprise", "bet", "architecte"] as const;
export const ACCESS_LEVELS = ["manager", "standard"] as const;
export const LOCALES = ["fr", "ar", "en"] as const;
export const PHASES = ["lancement", "etudes", "travaux", "pre_reception", "apres_ouverture", "cloture"] as const;
export const MEMBER_ROLES = ["chattal", "client", "architecte", "bet", "entreprise"] as const;
export const UPDATE_STATUS = ["soumis", "valide", "rejete"] as const;
export const UPDATE_SOURCE = ["declaration", "constat"] as const;
export const RESERVE_STATUS = ["ouverte", "en_cours", "a_verifier", "levee"] as const;
export const SEVERITIES = ["mineure", "moyenne", "majeure"] as const;
export const DOSSIER_TYPES = ["autorisation", "electricite", "eau", "essais", "reception", "autre"] as const;
export const PRIORITIES = ["normale", "haute", "critique"] as const;
export const STEP_STATUS = ["a_faire", "en_cours", "fait", "bloque"] as const;
export const DOC_CATEGORIES = [
  "plans", "plans_autorises", "planning", "rapport", "cr_reunion", "pv_bet", "photo",
  "dossier", "marche", "devis", "courrier", "situation", "pv_reception", "doe", "autre",
] as const;
export const MEETING_TYPES = ["kickoff", "chantier", "coordination", "visite_client", "visite_bet", "commission", "reception", "autre"] as const;
export const MEETING_STATUS = ["planifiee", "tenue", "annulee"] as const;
export const ATTENDANCE = ["invite", "present", "absent", "excuse"] as const;

export type OrgType = (typeof ORG_TYPES)[number];
export type Phase = (typeof PHASES)[number];
export type MemberRole = (typeof MEMBER_ROLES)[number];
export type DossierType = (typeof DOSSIER_TYPES)[number];
export type StepStatus = (typeof STEP_STATUS)[number];
export type DocCategory = (typeof DOC_CATEGORIES)[number];
export type ReserveStatus = (typeof RESERVE_STATUS)[number];

// ---------------------------------------------------------------- Sociétés et personnes
export const organizations = mysqlTable("organizations", {
  id: id().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  type: mysqlEnum("type", ORG_TYPES).notNull(),
  trade: varchar("trade", { length: 120 }), // métier ou discipline (CFO, plomberie, BET froid…)
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 190 }),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
});

export const users = mysqlTable("users", {
  id: id().primaryKey(),
  email: varchar("email", { length: 190 }).notNull(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  orgId: id("org_id").notNull().references(() => organizations.id),
  // manager CHATTAL = tous les sites ; manager client = tous les sites de ce client ; standard = sites attribués.
  access: mysqlEnum("access", ACCESS_LEVELS).notNull().default("standard"),
  passwordHash: varchar("password_hash", { length: 255 }),
  locale: mysqlEnum("locale", LOCALES).notNull().default("fr"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: datetime("last_login_at"),
  createdAt: now(),
}, (t) => [uniqueIndex("users_email").on(t.email)]);

export const sessions = mysqlTable("sessions", {
  tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
  userId: id("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: datetime("expires_at").notNull(),
  createdAt: now(),
});

// Liens d'invitation et de réinitialisation du mot de passe (usage unique).
export const authTokens = mysqlTable("auth_tokens", {
  tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
  userId: id("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: mysqlEnum("purpose", ["invite", "reset"]).notNull(),
  expiresAt: datetime("expires_at").notNull(),
  usedAt: datetime("used_at"),
});

// ---------------------------------------------------------------- Sites
export const projects = mysqlTable("projects", {
  id: id().primaryKey(),
  code: varchar("code", { length: 40 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  format: varchar("format", { length: 60 }).notNull().default("Carrefour Market"),
  city: varchar("city", { length: 80 }),
  address: varchar("address", { length: 255 }),
  clientOrgId: id("client_org_id").notNull().references(() => organizations.id),
  phase: mysqlEnum("phase", PHASES).notNull().default("lancement"),
  kickoffDate: date("kickoff_date", { mode: "string" }),
  startDate: date("start_date", { mode: "string" }),
  targetOpeningDate: date("target_opening_date", { mode: "string" }),
  openingDate: date("opening_date", { mode: "string" }), // ouverture réelle
  closedAt: date("closed_at", { mode: "string" }),
  // Assurance tous risques chantier : montant total du site, réparti entre les marchés et déduit des décomptes.
  trcTotal: decimal("trc_total", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
  // Entreprise qui tient le compte prorata : les autres lui règlent leur participation par chèque.
  prorataHolderOrgId: id("prorata_holder_org_id"),
  notes: text("notes"),
  createdBy: id("created_by"),
  createdAt: now(),
}, (t) => [uniqueIndex("projects_code").on(t.code)]);

export const projectMembers = mysqlTable("project_members", {
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: id("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: mysqlEnum("role", MEMBER_ROLES).notNull(),
  createdAt: now(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("pm_user").on(t.userId)]);

// ---------------------------------------------------------------- Travaux
export const lots = mysqlTable("lots", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 20 }),
  name: varchar("name", { length: 160 }).notNull(),
  contractorOrgId: id("contractor_org_id").references(() => organizations.id),
  betOrgId: id("bet_org_id").references(() => organizations.id),
  weight: decimal("weight", { precision: 8, scale: 2, mode: "number" }).notNull().default(1),
  sort: int("sort").notNull().default(0),
}, (t) => [index("lots_project").on(t.projectId)]);

export const tasks = mysqlTable("tasks", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  lotId: id("lot_id").notNull().references(() => lots.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  zone: varchar("zone", { length: 120 }),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  weight: decimal("weight", { precision: 8, scale: 2, mode: "number" }).notNull().default(1),
  verified: decimal("verified", { precision: 5, scale: 2, mode: "number" }).notNull().default(0), // seul chiffre qui compte
  statusNote: text("status_note"), // dernier état constaté, en clair
  remarks: text("remarks"), // action restante
  responsible: varchar("responsible", { length: 160 }), // responsable indicatif quand plusieurs sociétés partagent un lot
  priority: mysqlEnum("priority", PRIORITIES).notNull().default("normale"),
  isExtra: boolean("is_extra").notNull().default(false), // travaux supplémentaires / modifications
  sort: int("sort").notNull().default(0),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("tasks_project").on(t.projectId), index("tasks_lot").on(t.lotId)]);

export const progressUpdates = mysqlTable("progress_updates", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  taskId: id("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  source: mysqlEnum("source", UPDATE_SOURCE).notNull(),
  pct: decimal("pct", { precision: 5, scale: 2, mode: "number" }).notNull(),
  keptPct: decimal("kept_pct", { precision: 5, scale: 2, mode: "number" }),
  note: text("note"),
  status: mysqlEnum("status", UPDATE_STATUS).notNull().default("soumis"),
  submittedBy: id("submitted_by").notNull().references(() => users.id),
  submittedAt: datetime("submitted_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  reviewedBy: id("reviewed_by").references(() => users.id),
  reviewedAt: datetime("reviewed_at"),
  reviewNote: text("review_note"),
}, (t) => [index("pu_project_status").on(t.projectId, t.status), index("pu_task").on(t.taskId)]);

// ---------------------------------------------------------------- Réserves
export const reserves = mysqlTable("reserves", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  lotId: id("lot_id").notNull().references(() => lots.id),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  zone: varchar("zone", { length: 120 }),
  severity: mysqlEnum("severity", SEVERITIES).notNull().default("moyenne"),
  dueDate: date("due_date", { mode: "string" }),
  status: mysqlEnum("status", RESERVE_STATUS).notNull().default("ouverte"),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(),
  closedBy: id("closed_by").references(() => users.id),
  closedAt: datetime("closed_at"),
}, (t) => [index("res_project_status").on(t.projectId, t.status)]);

export const reserveEvents = mysqlTable("reserve_events", {
  id: id().primaryKey(),
  reserveId: id("reserve_id").notNull().references(() => reserves.id, { onDelete: "cascade" }),
  actorId: id("actor_id").notNull().references(() => users.id),
  fromStatus: mysqlEnum("from_status", RESERVE_STATUS),
  toStatus: mysqlEnum("to_status", RESERVE_STATUS).notNull(),
  comment: text("comment"),
  createdAt: now(),
}, (t) => [index("rev_reserve").on(t.reserveId)]);

// ---------------------------------------------------------------- Dossiers administratifs (suivi par étapes)
export const dossiers = mysqlTable("dossiers", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  type: mysqlEnum("type", DOSSIER_TYPES).notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  // Entreprise concernée (électricien pour le dossier électricité, plombier pour l'eau) : seule entreprise à le voir.
  concernedOrgId: id("concerned_org_id").references(() => organizations.id),
  // Dossier « autre » ouvert à tous les intervenants du site (sinon : pilotage et entreprise concernée).
  shared: boolean("shared").notNull().default(false),
  notes: text("notes"),
  sort: int("sort").notNull().default(0),
  createdAt: now(),
}, (t) => [index("dossiers_project").on(t.projectId)]);

export const dossierSteps = mysqlTable("dossier_steps", {
  id: id().primaryKey(),
  dossierId: id("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  sort: int("sort").notNull().default(0),
  status: mysqlEnum("status", STEP_STATUS).notNull().default("a_faire"),
  doneDate: date("done_date", { mode: "string" }),
  dueDate: date("due_date", { mode: "string" }),
  note: text("note"),
  deliverable: varchar("deliverable", { length: 200 }), // livrable attendu (PV, rapport, certificat…)
  updatedBy: id("updated_by").references(() => users.id),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("steps_dossier").on(t.dossierId), index("steps_project").on(t.projectId)]);

// ---------------------------------------------------------------- Documents (avec indices)
export const documents = mysqlTable("documents", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  category: mysqlEnum("category", DOC_CATEGORIES).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  dossierId: id("dossier_id").references(() => dossiers.id, { onDelete: "set null" }),
  lotId: id("lot_id").references(() => lots.id, { onDelete: "set null" }),
  entityType: varchar("entity_type", { length: 30 }), // reserve, journal, reunion, etape, declaration
  entityId: id("entity_id"),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [index("docs_project_cat").on(t.projectId, t.category), index("docs_entity").on(t.entityType, t.entityId)]);

export const documentVersions = mysqlTable("document_versions", {
  id: id().primaryKey(),
  documentId: id("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  indice: varchar("indice", { length: 10 }), // A, B, C… pour les plans
  storagePath: varchar("storage_path", { length: 255 }).notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 120 }).notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  note: text("note"),
  uploadedBy: id("uploaded_by").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [index("dv_document").on(t.documentId), uniqueIndex("dv_path").on(t.storagePath)]);

// ---------------------------------------------------------------- Réunions
export const meetings = mysqlTable("meetings", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  type: mysqlEnum("type", MEETING_TYPES).notNull().default("chantier"),
  title: varchar("title", { length: 200 }).notNull(),
  startsAt: datetime("starts_at").notNull(), // UTC
  durationMin: int("duration_min").notNull().default(60),
  location: varchar("location", { length: 200 }),
  agenda: text("agenda"),
  status: mysqlEnum("status", MEETING_STATUS).notNull().default("planifiee"),
  minutes: json("minutes"), // compte rendu structuré : points par lot, décisions
  reminder3dSentAt: datetime("reminder_3d_sent_at"),
  reminder24hSentAt: datetime("reminder_24h_sent_at"),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(), // sert à la règle « rappel J-3 seulement si programmée plus de 3 jours avant »
}, (t) => [index("meet_project").on(t.projectId), index("meet_starts").on(t.startsAt)]);

export const meetingParticipants = mysqlTable("meeting_participants", {
  id: id().primaryKey(),
  meetingId: id("meeting_id").notNull().references(() => meetings.id, { onDelete: "cascade" }),
  userId: id("user_id").references(() => users.id, { onDelete: "set null" }),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 190 }),
  orgId: id("org_id").references(() => organizations.id),
  attendance: mysqlEnum("attendance", ATTENDANCE).notNull().default("invite"),
}, (t) => [index("mp_meeting").on(t.meetingId)]);

export const meetingActions = mysqlTable("meeting_actions", {
  id: id().primaryKey(),
  meetingId: id("meeting_id").notNull().references(() => meetings.id, { onDelete: "cascade" }),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  lotId: id("lot_id").references(() => lots.id, { onDelete: "set null" }),
  text: text("text").notNull(),
  ownerOrgId: id("owner_org_id").references(() => organizations.id),
  ownerName: varchar("owner_name", { length: 160 }),
  dueDate: date("due_date", { mode: "string" }),
  done: boolean("done").notNull().default(false),
  doneAt: datetime("done_at"),
}, (t) => [index("ma_project_done").on(t.projectId, t.done)]);

// ---------------------------------------------------------------- Journal de visite
export const dailyLogs = mysqlTable("daily_logs", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  logDate: date("log_date", { mode: "string" }).notNull(),
  summary: text("summary"),
  priorities: text("priorities"),
  authorId: id("author_id").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [uniqueIndex("logs_project_date").on(t.projectId, t.logDate)]);

export const dailyLogCompanies = mysqlTable("daily_log_companies", {
  logId: id("log_id").notNull().references(() => dailyLogs.id, { onDelete: "cascade" }),
  orgId: id("org_id").notNull().references(() => organizations.id),
  headcount: int("headcount").notNull().default(0),
  work: text("work"),
}, (t) => [primaryKey({ columns: [t.logId, t.orgId] })]);

// ---------------------------------------------------------------- Finances (pilotage uniquement)
// Du devis au bon de commande : devis déposé, devis confirmé par le client (bon de commande attendu), puis bon de commande émis et signé.
export const PO_STATUS = ["devis", "devis_valide", "preparation", "emis", "signe"] as const;
export const AMENDMENT_STATUS = ["propose", "valide", "signe"] as const;
export const STATEMENT_STATUS = ["recu", "verifie", "valide", "facture", "paye"] as const;
export type StatementStatus = (typeof STATEMENT_STATUS)[number];
const money = (name: string) => decimal(name, { precision: 14, scale: 2, mode: "number" });

/** Bon de commande d'un intervenant sur un site. Montants hors taxes. */
export const purchaseOrders = mysqlTable("purchase_orders", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  orgId: id("org_id").notNull().references(() => organizations.id),
  lotId: id("lot_id").references(() => lots.id, { onDelete: "set null" }),
  number: varchar("number", { length: 60 }),
  orderDate: date("order_date", { mode: "string" }),
  object: varchar("object", { length: 255 }),
  amountHt: money("amount_ht").notNull().default(0),
  vatRate: decimal("vat_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(20),
  // Taux appliqués par défaut à chaque décompte ; chaque décompte reste modifiable.
  retentionPct: decimal("retention_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(10),
  // Participation au compte prorata : pourcentage du marché TTC, réglée par chèque à l'entreprise qui tient le compte.
  proratePct: decimal("prorate_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(2),
  prorataPaidOn: date("prorata_paid_on", { mode: "string" }),
  status: mysqlEnum("status", PO_STATUS).notNull().default("emis"),
  // Retenue de garantie : libérée (montant et date) puis payée, après le décompte définitif.
  retentionReleasedHt: money("retention_released_ht").notNull().default(0),
  retentionReleasedOn: date("retention_released_on", { mode: "string" }),
  retentionPaidOn: date("retention_paid_on", { mode: "string" }),
  notes: text("notes"),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [index("po_project").on(t.projectId)]);

/** Ligne du bordereau de prix d'un bon de commande. Quand un bordereau existe, le montant du bon de commande en est la somme. */
export const poLines = mysqlTable("po_lines", {
  id: id().primaryKey(),
  poId: id("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sort: int("sort").notNull().default(0),
  ref: varchar("ref", { length: 30 }),
  label: varchar("label", { length: 400 }).notNull(),
  unit: varchar("unit", { length: 20 }),
  qty: decimal("qty", { precision: 14, scale: 3, mode: "number" }).notNull().default(0),
  unitPrice: money("unit_price").notNull().default(0),
}, (t) => [index("pol_po").on(t.poId)]);

/** Avenant : plus-value ou moins-value sur un bon de commande. Ne compte dans le marché qu'une fois validé ou signé. */
export const amendments = mysqlTable("amendments", {
  id: id().primaryKey(),
  poId: id("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  number: varchar("number", { length: 60 }),
  amendmentDate: date("amendment_date", { mode: "string" }),
  object: varchar("object", { length: 255 }).notNull(),
  amountHt: money("amount_ht").notNull(), // négatif pour une moins-value
  status: mysqlEnum("status", AMENDMENT_STATUS).notNull().default("propose"),
  createdAt: now(),
}, (t) => [index("am_po").on(t.poId)]);

/** Décompte (situation de travaux). Le cumul est celui des travaux depuis l'origine ; les retenues sont celles de ce décompte. */
export const statements = mysqlTable("statements", {
  id: id().primaryKey(),
  poId: id("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  number: int("number").notNull(),
  statementDate: date("statement_date", { mode: "string" }).notNull(),
  cumulativeHt: money("cumulative_ht").notNull(),
  // Avec un bordereau : part du cumul saisie hors bordereau (travaux d'avenant, forfaits). Le reste vient des quantités.
  offLinesHt: money("off_lines_ht").notNull().default(0),
  retentionHt: money("retention_ht").notNull().default(0),
  prorataHt: money("prorata_ht").notNull().default(0),
  trcHt: money("trc_ht").notNull().default(0), // part d'assurance tous risques chantier déduite sur ce décompte
  advanceHt: money("advance_ht").notNull().default(0),
  penaltiesHt: money("penalties_ht").notNull().default(0),
  isFinal: boolean("is_final").notNull().default(false),
  status: mysqlEnum("status", STATEMENT_STATUS).notNull().default("recu"),
  // Date de passage de chaque étape et dernier auteur d'un changement d'étape.
  verifiedOn: date("verified_on", { mode: "string" }),
  validatedOn: date("validated_on", { mode: "string" }),
  invoicedOn: date("invoiced_on", { mode: "string" }),
  paidOn: date("paid_on", { mode: "string" }),
  statusBy: id("status_by").references(() => users.id),
  note: text("note"),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [index("st_po").on(t.poId), index("st_project").on(t.projectId)]);

/** Quantité cumulée d'une ligne du bordereau à la date d'un décompte. */
export const statementLines = mysqlTable("statement_lines", {
  statementId: id("statement_id").notNull().references(() => statements.id, { onDelete: "cascade" }),
  poLineId: id("po_line_id").notNull().references(() => poLines.id, { onDelete: "cascade" }),
  cumulativeQty: decimal("cumulative_qty", { precision: 14, scale: 3, mode: "number" }).notNull().default(0),
}, (t) => [primaryKey({ columns: [t.statementId, t.poLineId] })]);

/** Dépense commune du chantier (eau, électricité, gardiennage, nettoyage…), répartie au prorata des marchés. */
export const prorataExpenses = mysqlTable("prorata_expenses", {
  id: id().primaryKey(),
  projectId: id("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 200 }).notNull(),
  expenseDate: date("expense_date", { mode: "string" }),
  amountHt: money("amount_ht").notNull(),
  createdBy: id("created_by").notNull().references(() => users.id),
  createdAt: now(),
}, (t) => [index("pe_project").on(t.projectId)]);

// ---------------------------------------------------------------- Traçabilité et e-mails
export const auditEvents = mysqlTable("audit_events", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  projectId: id("project_id"),
  actorId: id("actor_id"),
  entity: varchar("entity", { length: 40 }).notNull(),
  entityId: id("entity_id"),
  action: varchar("action", { length: 40 }).notNull(),
  data: json("data"),
  createdAt: now(),
}, (t) => [index("audit_project").on(t.projectId, t.createdAt)]);

export const emailOutbox = mysqlTable("email_outbox", {
  id: id().primaryKey(),
  toEmail: varchar("to_email", { length: 190 }).notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  bodyText: text("body_text").notNull(),
  icsContent: text("ics_content"),
  status: mysqlEnum("status", ["en_attente", "envoye", "echec"]).notNull().default("en_attente"),
  error: text("error"),
  sentAt: datetime("sent_at"),
  createdAt: now(),
}, (t) => [index("outbox_status").on(t.status)]);
