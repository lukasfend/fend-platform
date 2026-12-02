import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

// ---- Better Auth core tables (field names follow Better Auth's Drizzle schema) ----
export const platformRole = pgEnum("platform_role", ["user", "admin"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  role: platformRole("role").notNull().default("user"),
  inviteQuota: integer("invite_quota").notNull().default(3),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_id_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("account_user_id_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

// ---- Fend tables ----
export const workspaceKind = pgEnum("workspace_kind", ["personal", "group"]);
export const memberRole = pgEnum("member_role", ["owner", "editor", "viewer"]);

export const workspace = pgTable("workspace", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  kind: workspaceKind("kind").notNull(),
  createdAt: createdAt(),
});

export const membership = pgTable(
  "membership",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

export const invitation = pgTable("invitation", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  codeHash: text("code_hash").notNull().unique(),
  email: text("email"),
  invitedById: text("invited_by_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  claimedEmail: text("claimed_email"),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  redeemedById: text("redeemed_by_id").references(() => user.id, { onDelete: "set null" }),
  // Not a foreign key: survives deletion of the redeeming user, so single use and quota stay intact.
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
});

// ---- Admin cockpit metrics (Task 8b): daily aggregates only; no cookies, IPs or user agents are stored ----
export const deviceKind = pgEnum("device_kind", ["desktop", "mobile", "tablet"]);
export const webVitalMetric = pgEnum("web_vital_metric", ["LCP", "INP", "CLS", "TTFB"]);

export const pageViewDaily = pgTable(
  "page_view_daily",
  {
    day: date("day", { mode: "string" }).notNull(),
    path: text("path").notNull(),
    referrerHost: text("referrer_host").notNull().default(""),
    device: deviceKind("device").notNull(),
    views: integer("views").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.path, t.referrerHost, t.device] })],
);

export const webVitalDaily = pgTable(
  "web_vital_daily",
  {
    day: date("day", { mode: "string" }).notNull(),
    path: text("path").notNull(),
    metric: webVitalMetric("metric").notNull(),
    samples: integer("samples").notNull().default(0),
    sum: doublePrecision("sum").notNull().default(0),
    // Histogram: { "<bucket index>": count }, bucket edges in metrics.ts (BUCKET_EDGES).
    p75Bucket: jsonb("p75_bucket").$type<Record<string, number>>().notNull().default({}),
  },
  (t) => [primaryKey({ columns: [t.day, t.path, t.metric] })],
);

export const errorEvent = pgTable(
  "error_event",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    path: text("path").notNull(),
    kind: text("kind").notNull(),
    message: text("message").notNull(),
    digest: text("digest"),
  },
  (t) => [index("error_event_at_idx").on(t.at)],
);

/** Small key-value store for housekeeping state (e.g. when metrics were last pruned). */
export const meta = pgTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type User = typeof user.$inferSelect;
export type Workspace = typeof workspace.$inferSelect;
