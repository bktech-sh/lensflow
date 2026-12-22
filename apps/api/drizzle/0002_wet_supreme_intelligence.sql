CREATE TABLE "invite_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"note" text,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"used_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_codes_uses_ck" CHECK ("invite_codes"."max_uses" >= 1 and "invite_codes"."used_count" >= 0 and "invite_codes"."used_count" <= "invite_codes"."max_uses")
);
--> statement-breakpoint
ALTER TABLE "invite_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "invite_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "invite_codes_hash_uq" ON "invite_codes" USING btree ("code_hash");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_invite_id_invite_codes_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."invite_codes"("id") ON DELETE set null ON UPDATE no action;