CREATE TABLE IF NOT EXISTS "expense_type_rules" (
	"user_id" text NOT NULL,
	"name_key" text NOT NULL,
	"expense_type" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_type_rules_pkey" PRIMARY KEY("user_id","name_key"),
	CONSTRAINT "expense_type_rules_expense_type_check" CHECK ("expense_type_rules"."expense_type" in ('fixed', 'variable'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saving_commitments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"category_id" uuid NOT NULL,
	"month" date NOT NULL,
	"baseline_cents" bigint NOT NULL,
	"limit_cents" bigint NOT NULL,
	"budget_cents" bigint NOT NULL,
	"goal_id" uuid,
	"saving_cents" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saving_commitments_user_id_category_id_key" UNIQUE("user_id","category_id"),
	CONSTRAINT "saving_commitments_month_check" CHECK (extract(day from "saving_commitments"."month") = 1),
	CONSTRAINT "saving_commitments_amounts_check" CHECK ("saving_commitments"."baseline_cents" >= 0 and "saving_commitments"."limit_cents" > 0 and "saving_commitments"."budget_cents" > 0 and "saving_commitments"."saving_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "reserve_months" smallint;
--> statement-breakpoint
ALTER TABLE "recurrences" ADD COLUMN IF NOT EXISTS "expense_type" text;
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "expense_type" text;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "expense_type_rules" ADD CONSTRAINT "expense_type_rules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "saving_commitments" ADD CONSTRAINT "saving_commitments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "saving_commitments" ADD CONSTRAINT "saving_commitments_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "saving_commitments" ADD CONSTRAINT "saving_commitments_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "goals_user_reserve_key" ON "goals" USING btree ("user_id") WHERE "goals"."reserve_months" is not null and "goals"."archived_at" is null;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "goals" ADD CONSTRAINT "goals_reserve_months_check" CHECK ("goals"."reserve_months" in (1, 3, 6));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_expense_type_check" CHECK ("recurrences"."expense_type" in ('fixed', 'variable'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "transactions" ADD CONSTRAINT "transactions_expense_type_check" CHECK ("transactions"."expense_type" in ('fixed', 'variable'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
