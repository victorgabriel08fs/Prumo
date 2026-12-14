CREATE TABLE "range_readings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"odometer_km" integer NOT NULL,
	"range_km" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "range_readings_odometer_check" CHECK ("range_readings"."odometer_km" >= 0),
	CONSTRAINT "range_readings_range_check" CHECK ("range_readings"."range_km" between 0 and 3000)
);
--> statement-breakpoint
ALTER TABLE "range_readings" ADD CONSTRAINT "range_readings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "range_readings" ADD CONSTRAINT "range_readings_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "range_readings_vehicle_odometer_key" ON "range_readings" USING btree ("vehicle_id","odometer_km");--> statement-breakpoint
CREATE INDEX "range_readings_user_idx" ON "range_readings" USING btree ("user_id");