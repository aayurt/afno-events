import { isSuperAdmin } from '@/access/isSuperAdmin'
import { MONEY_ROLES } from '@/access/tenancy'
import type { Access } from 'payload'

export const filterByTenantRead: Access = (args) => {
  // Allow public tenants to be read by anyone
  if (!args.req.user) {
    return {
      allowPublicRead: {
        equals: true,
      },
    }
  }

  return true
}

export const canMutateTenant: Access = ({ req }) => {
  if (!req.user) {
    return false
  }

  if (isSuperAdmin(req.user)) {
    return true
  }

  return {
    id: {
      in:
        req.user?.tenants
          ?.map(({ roles, tenant }) =>
            MONEY_ROLES.some((role) => roles?.includes(role as never))
              ? tenant && (typeof tenant === 'string' ? tenant : tenant)
              : null,
          )
          .filter(Boolean) || [],
    },
  }
}
