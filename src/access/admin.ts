import type { Access } from 'payload'
import { isPlatformAdmin } from './tenancy'

export { isOrganiser, isPlatformAdmin } from './tenancy'

/**
 * Platform-level admin. Organiser permissions are tenant-scoped and live in
 * `@/access/tenancy` — do not add global organiser roles here.
 */
export const isPlatformAdminAccess: Access = ({ req }) => isPlatformAdmin(req.user)

/** @deprecated Use `isPlatformAdminAccess` (or a tenancy helper). */
export const isAdmin = isPlatformAdminAccess
