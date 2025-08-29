CREATE TABLE "app_secrets" (
	"id" serial PRIMARY KEY NOT NULL,
	"key_name" text NOT NULL,
	"key_value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keys" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "app_secrets_key_name_unique" ON "app_secrets" USING btree ("key_name");--> statement-breakpoint
CREATE UNIQUE INDEX "keys_name_unique" ON "keys" USING btree ("name");