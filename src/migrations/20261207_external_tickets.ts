import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Third-party ticket sales: an event can point at an external link
 * (Eventbrite, Fatsoma, a bank-transfer page) instead of selling in-platform.
 *
 * Postgres cannot drop an enum value in place, so `down` is intentionally a
 * no-op — same approach as `20261204_moderator_role`.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_events_pricing_type" ADD VALUE IF NOT EXISTS 'external';
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Irreversible: removing an enum value risks event data. Leaving 'external'
  // in place is harmless.
}
