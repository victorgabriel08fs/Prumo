CREATE TABLE "recurrence_dismissals" (
	"user_id" text NOT NULL,
	"merchant_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrence_dismissals_pkey" PRIMARY KEY("user_id","merchant_key"),
	CONSTRAINT "recurrence_dismissals_merchant_key_check" CHECK (char_length("recurrence_dismissals"."merchant_key") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "converted" jsonb;--> statement-breakpoint
ALTER TABLE "recurrence_dismissals" ADD CONSTRAINT "recurrence_dismissals_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;