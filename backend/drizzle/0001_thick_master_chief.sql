ALTER TABLE "keys" RENAME COLUMN "name" TO "VITE_EMAILJS_TEMPLATE_ID";--> statement-breakpoint
ALTER TABLE "keys" RENAME COLUMN "value" TO "VITE_EMAILJS_PUBLIC_KEY";--> statement-breakpoint
DROP INDEX "keys_name_unique";--> statement-breakpoint
ALTER TABLE "keys" ADD COLUMN "VITE_EMAILJS_SERVICE_ID" text;