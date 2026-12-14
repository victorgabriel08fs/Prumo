CREATE TABLE "fuel_fill_ups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"occurred_on" date NOT NULL,
	"odometer_km" integer NOT NULL,
	"liters_ml" integer NOT NULL,
	"total_cents" bigint NOT NULL,
	"fuel" text NOT NULL,
	"full_tank" boolean DEFAULT true NOT NULL,
	"missed_previous" boolean DEFAULT false NOT NULL,
	"dashboard_range_km" integer,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fuel_fill_ups_odometer_check" CHECK ("fuel_fill_ups"."odometer_km" >= 0),
	CONSTRAINT "fuel_fill_ups_liters_check" CHECK ("fuel_fill_ups"."liters_ml" between 1 and 500000),
	CONSTRAINT "fuel_fill_ups_total_check" CHECK ("fuel_fill_ups"."total_cents" > 0),
	CONSTRAINT "fuel_fill_ups_fuel_check" CHECK ("fuel_fill_ups"."fuel" in ('gasoline', 'ethanol', 'diesel')),
	CONSTRAINT "fuel_fill_ups_range_check" CHECK ("fuel_fill_ups"."dashboard_range_km" is null or "fuel_fill_ups"."dashboard_range_km" between 1 and 3000)
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'car' NOT NULL,
	"fuel" text NOT NULL,
	"tank_ml" integer,
	"initial_odometer_km" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicles_name_check" CHECK (char_length("vehicles"."name") between 1 and 40),
	CONSTRAINT "vehicles_kind_check" CHECK ("vehicles"."kind" in ('car', 'motorcycle')),
	CONSTRAINT "vehicles_fuel_check" CHECK ("vehicles"."fuel" in ('flex', 'gasoline', 'ethanol', 'diesel')),
	CONSTRAINT "vehicles_tank_check" CHECK ("vehicles"."tank_ml" is null or "vehicles"."tank_ml" between 1000 and 500000),
	CONSTRAINT "vehicles_initial_odometer_check" CHECK ("vehicles"."initial_odometer_km" is null or "vehicles"."initial_odometer_km" >= 0)
);
--> statement-breakpoint
ALTER TABLE "fuel_fill_ups" ADD CONSTRAINT "fuel_fill_ups_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fuel_fill_ups" ADD CONSTRAINT "fuel_fill_ups_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fuel_fill_ups" ADD CONSTRAINT "fuel_fill_ups_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fuel_fill_ups_vehicle_date_idx" ON "fuel_fill_ups" USING btree ("vehicle_id","occurred_on","odometer_km");--> statement-breakpoint
CREATE UNIQUE INDEX "fuel_fill_ups_vehicle_odometer_key" ON "fuel_fill_ups" USING btree ("vehicle_id","odometer_km");--> statement-breakpoint
CREATE UNIQUE INDEX "fuel_fill_ups_transaction_key" ON "fuel_fill_ups" USING btree ("transaction_id") WHERE "fuel_fill_ups"."transaction_id" is not null;--> statement-breakpoint
CREATE INDEX "fuel_fill_ups_user_idx" ON "fuel_fill_ups" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "vehicles_user_idx" ON "vehicles" USING btree ("user_id");