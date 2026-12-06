CREATE TABLE "families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guardian" text NOT NULL,
	"recovery" text NOT NULL,
	"account" text,
	"settlement" text,
	"deploy_txs" jsonb,
	"setup_step" integer DEFAULT 0 NOT NULL,
	"setup_txs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fund_tx" text,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "families_guardian_unique" UNIQUE("guardian")
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "family_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_family_created_idx" ON "payments" USING btree ("family_id","created_at");