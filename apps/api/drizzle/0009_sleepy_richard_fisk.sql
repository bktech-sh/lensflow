CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"gallery_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"year" integer NOT NULL,
	"token" text NOT NULL,
	"items" jsonb NOT NULL,
	"paid" integer DEFAULT 0 NOT NULL,
	"due_date" text,
	"note" text DEFAULT '' NOT NULL,
	"lock_until" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "payment_info" text;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "qris_version" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_gallery_id_galleries_id_fk" FOREIGN KEY ("gallery_id") REFERENCES "public"."galleries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_gallery_uq" ON "invoices" USING btree ("gallery_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_token_uq" ON "invoices" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_studio_seq_uq" ON "invoices" USING btree ("studio_id","seq");