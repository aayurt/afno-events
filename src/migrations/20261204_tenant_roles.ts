import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Tenant-based roles: new membership roles + per-member event scoping for
 * door staff. The retired global `admin` value stays in `enum_users_role`
 * (Postgres cannot drop an enum value in place); `scripts/backfill-tenant-roles.ts`
 * moves those users to `role = 'user'` plus a `tenant-owner` membership.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_users_tenants_roles" ADD VALUE IF NOT EXISTS 'tenant-owner';
    ALTER TYPE "public"."enum_users_tenants_roles" ADD VALUE IF NOT EXISTS 'tenant-manager';
    ALTER TYPE "public"."enum_users_tenants_roles" ADD VALUE IF NOT EXISTS 'tenant-check-in';

    CREATE TABLE IF NOT EXISTS "users_tenants_assigned_events" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "event_id" integer NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "users_tenants_assigned_events"
        ADD CONSTRAINT "users_tenants_assigned_events_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."users_tenants"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      ALTER TABLE "users_tenants_assigned_events"
        ADD CONSTRAINT "users_tenants_assigned_events_event_id_fk"
        FOREIGN KEY ("event_id") REFERENCES "public"."events"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    CREATE INDEX IF NOT EXISTS "users_tenants_assigned_events_order_idx"
      ON "users_tenants_assigned_events" USING btree ("_order", "_parent_id");
    CREATE INDEX IF NOT EXISTS "users_tenants_assigned_events_parent_id_idx"
      ON "users_tenants_assigned_events" USING btree ("_parent_id");
    CREATE INDEX IF NOT EXISTS "users_tenants_assigned_events_event_idx"
      ON "users_tenants_assigned_events" USING btree ("event_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "users_tenants_assigned_events" CASCADE;
  `)
}
