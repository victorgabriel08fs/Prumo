import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  jsonb,
  pgTable,
  smallint,
  text,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, oneOf, timestamptz, updatedAt } from "./columns";
import { ENTRY_LAYOUTS, REPORT_BASES, THEMES } from "./enums";

/**
 * The blocks of the Início a person chose (src/lib/home/layout.ts): the
 * movable ones, in order. Ids are plain strings: a retired id may linger
 * here, and reading ignores it.
 */
export type StoredHomeLayout = { id: string; visible: boolean }[];

/**
 * The notices a person chose (src/lib/notifications/preferences.ts). Read
 * field by field: an event added later, or a missing field, takes the
 * default.
 */
export type StoredNotificationPreferences = {
  events?: Record<string, boolean>;
  billsLeadDays?: number;
  showAmounts?: boolean;
};

/**
 * Settings of single blocks of the Início, by block id
 * (src/lib/home/block-settings.ts). Read defensively: an unknown key or a
 * malformed value takes the default.
 */
export type StoredHomeBlockSettings = {
  "daily-spend"?: { hiddenAccountIds?: string[] };
};

/** Owner preferences, one row per user. */
export const userSettings = pgTable(
  "user_settings",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    currency: char("currency", { length: 3 }).notNull().default("BRL"),
    locale: text("locale").notNull().default("pt-BR"),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    monthStartDay: smallint("month_start_day").notNull().default(1),
    // The app is dark by default (doc 02 §3.11); see src/lib/theme.ts.
    theme: text("theme", { enum: THEMES }).notNull().default("dark"),
    // "Tudo numa tela" (compact) or "Duas etapas" (steps), doc 02 §6.5.
    entryLayout: text("entry_layout", { enum: ENTRY_LAYOUTS })
      .notNull()
      .default("compact"),
    privacyModeDefault: boolean("privacy_mode_default")
      .notNull()
      .default(false),
    reportBasis: text("report_basis", { enum: REPORT_BASES })
      .notNull()
      .default("accrual"),
    onboardingDoneAt: timestamptz("onboarding_done_at"),
    // Null: the app's own Início (doc 02 §6.3), later default blocks included.
    homeLayout: jsonb("home_layout").$type<StoredHomeLayout>(),
    // Null: every block with its defaults. Not in home_layout, where any
    // value marks the Início as customized.
    homeBlockSettings: jsonb(
      "home_block_settings",
    ).$type<StoredHomeBlockSettings>(),
    // Null: the default notices (doc 02 §6.14), later events included.
    notificationPrefs:
      jsonb("notification_prefs").$type<StoredNotificationPreferences>(),
    // "Bloqueio automático" (doc 02 §6.14), in minutes, 0 for "Nunca"; only
    // with the flag bloqueio_inatividade (src/lib/security/idle-lock.ts).
    idleLockMinutes: smallint("idle_lock_minutes").notNull().default(15),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "user_settings_month_start_day_check",
      sql`${t.monthStartDay} between 1 and 28`,
    ),
    check("user_settings_theme_check", oneOf(t.theme, THEMES)),
    check(
      "user_settings_entry_layout_check",
      oneOf(t.entryLayout, ENTRY_LAYOUTS),
    ),
    check(
      "user_settings_report_basis_check",
      oneOf(t.reportBasis, REPORT_BASES),
    ),
    check(
      "user_settings_home_layout_check",
      sql`${t.homeLayout} is null or jsonb_typeof(${t.homeLayout}) = 'array'`,
    ),
    check(
      "user_settings_home_block_settings_check",
      sql`${t.homeBlockSettings} is null or jsonb_typeof(${t.homeBlockSettings}) = 'object'`,
    ),
    check(
      "user_settings_idle_lock_minutes_check",
      sql`${t.idleLockMinutes} in (0, 1, 5, 15, 30, 60, 240)`,
    ),
    check(
      "user_settings_notification_prefs_check",
      sql`${t.notificationPrefs} is null or jsonb_typeof(${t.notificationPrefs}) = 'object'`,
    ),
  ],
);
