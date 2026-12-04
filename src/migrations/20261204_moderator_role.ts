import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Platform-wide `moderator` role: draft-event author who can work on any
 * organisation's unpublished events but can never publish. Review/publish stays
 * with `super-admin`.
 *
 * Postgres cannot drop an enum value in place, so `down` is intentionally a
 * no-op (same approach as the retired legacy `admin` value).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_users_role" ADD VALUE IF NOT EXISTS 'moderator';
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Irreversible: an added enum value cannot be removed without recreating the
  // type (which would risk user data). Leaving 'moderator' in place is safe.
}
