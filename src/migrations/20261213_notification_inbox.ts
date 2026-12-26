import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * In-app inbox: a "seen" marker so opening the inbox clears the bell without
 * marking items read, an event link so a re-publish cannot notify the same user
 * twice and so clean-up can drop rows after the event, plus the indexes the
 * badge and the list query need.
 *
 * Every statement is idempotent, so this is safe to run on a database that was
 * already updated by Payload's dev push.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "seen_at" timestamp(3) with time zone;
    ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "event_id" integer;
  `)

  await db.execute(sql`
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
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "notifications_event_idx" ON "notifications" USING btree ("event_id");
    CREATE INDEX IF NOT EXISTS "notifications_user_read_idx" ON "notifications" USING btree ("user_id","read");
    CREATE INDEX IF NOT EXISTS "notifications_user_created_at_idx" ON "notifications" USING btree ("user_id","created_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "notifications_user_created_at_idx";
    DROP INDEX IF EXISTS "notifications_user_read_idx";
    DROP INDEX IF EXISTS "notifications_event_idx";
  `)

  await db.execute(sql`
    DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'notifications_event_id_events_id_fk'
          AND table_name = 'notifications'
      ) THEN
        ALTER TABLE "notifications" DROP CONSTRAINT "notifications_event_id_events_id_fk";
      END IF;
    END $$;
  `)

  await db.execute(sql`
    ALTER TABLE "notifications" DROP COLUMN IF EXISTS "event_id";
    ALTER TABLE "notifications" DROP COLUMN IF EXISTS "seen_at";
  `)
}
