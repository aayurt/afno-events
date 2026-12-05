/**
 * Dev-only fixtures for verifying the organiser review loop (D1/D1b/D2/D3).
 *
 *   pnpm payload run scripts/qa-review-fixture.ts
 *
 * Creates (idempotently) an unverified organisation, an organiser account that
 * owns it, and three events in the states the organiser dashboard must tell
 * apart: rejected, pending review, draft.
 */
import bcrypt from 'bcrypt'
import { getPayload } from 'payload'

import config from '../src/payload.config'

const EMAIL = 'qa.review.fixture@example.com'
const PASSWORD = 'QaFixture1205!'
const TENANT_SLUG = 'qa-review-fixture'

const run = async () => {
  const payload = await getPayload({ config })

  const tenants = await payload.find({
    collection: 'tenants',
    where: { slug: { equals: TENANT_SLUG } },
    limit: 1,
    overrideAccess: true,
  })
  const tenant =
    tenants.docs[0] ??
    (await payload.create({
      collection: 'tenants',
      data: {
        name: 'QA Review Fixture',
        slug: TENANT_SLUG,
        status: 'pending',
        verified: false,
      } as any,
      overrideAccess: true,
    }))
  console.log('tenant', tenant.id)

  const users = await payload.find({
    collection: 'users',
    where: { email: { equals: EMAIL } },
    limit: 1,
    overrideAccess: true,
  })
  const user =
    users.docs[0] ??
    (await payload.create({
      collection: 'users',
      data: {
        email: EMAIL,
        password: PASSWORD,
        name: 'QA Review Fixture',
        role: 'user',
      } as any,
      overrideAccess: true,
    }))

  await payload.update({
    collection: 'users',
    id: user.id,
    data: {
      role: 'user',
      tenant: (tenant as any).id,
      tenants: [{ tenant: (tenant as any).id, roles: ['tenant-owner'] }],
    } as any,
    context: { allowRoleUpdate: true },
    overrideAccess: true,
  })
  console.log('user', user.id, EMAIL, PASSWORD)

  // better-auth keeps the login credential in the `accounts` row (not in
  // `users.password`), which the local API cannot write for this adapter — the
  // fixture therefore also needs:
  //
  //   INSERT INTO accounts (account_id, provider_id, user_id, password)
  //   VALUES ('<user id>', 'credential', <user id>, '<bcrypt hash, cost 10>');

  const start = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString()
  const end = new Date(Date.now() + 14 * 24 * 3600 * 1000 + 3 * 3600 * 1000).toISOString()

  const makeEvent = async (title: string, approvalStatus: string, enabled: boolean) => {
    const existing = await payload.find({
      collection: 'events',
      where: { and: [{ title: { equals: title } }, { tenant: { equals: (tenant as any).id } }] },
      limit: 1,
      overrideAccess: true,
    })
    if (existing.docs[0]) {
      console.log('event', (existing.docs[0] as any).id, title, approvalStatus, '(exists)')
      return existing.docs[0]
    }
    const created = await payload.create({
      collection: 'events',
      data: {
        title,
        startDatetime: start,
        endDatetime: end,
        location: { location: 'QA Venue', mapLocation: 'QA Venue' },
        tenant: (tenant as any).id,
        approvalStatus,
        enabled,
        isBookable: true,
        pricing: { type: 'free', priceRange: 'Free', ticketTypes: [{ name: 'Free Admission', price: 0 }] },
      } as any,
      overrideAccess: true,
    })
    console.log('event', created.id, title, approvalStatus)
    return created
  }

  await makeEvent('QA Fixture Rejected', 'rejected', false)
  await makeEvent('QA Fixture In Review', 'pending_review', false)
  await makeEvent('QA Fixture Draft', 'draft', false)

  await payload.destroy()
}

await run()
