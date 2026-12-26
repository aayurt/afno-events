-- In-app inbox: seen marker, event link and indexes.
-- Same statements as 20261213_notification_inbox.ts, safe to run twice.
--   psql "$DATABASE_URI" -f src/migrations/20261213_notification_inbox.sql

ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "seen_at" timestamp(3) with time zone;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "event_id" integer;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'notifications_event_id_events_id_fk'
      AND table_name = 'notifications'
  ) THEN
    ALTER TABLE "notifications"
      ADD CONSTRAINT "notifications_event_id_events_id_fk"
      FOREIGN KEY ("event_id") REFERENCES "public"."events"("id")
      ON DELETE set null ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "notifications_event_idx" ON "notifications" USING btree ("event_id");
CREATE INDEX IF NOT EXISTS "notifications_user_read_idx" ON "notifications" USING btree ("user_id","read");
CREATE INDEX IF NOT EXISTS "notifications_user_created_at_idx" ON "notifications" USING btree ("user_id","created_at");
