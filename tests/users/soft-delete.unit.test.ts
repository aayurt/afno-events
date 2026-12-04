import { describe, it, expect } from 'vitest'

import { Users } from '../../src/collections/Users/index'

/**
 * The Users collection now relies on Payload's native trash/`deletedAt` support
 * (`trash: true`) for soft deletes. The old custom "cancel the delete and set
 * deletedAt" beforeChange hook was removed, so these tests pin the current
 * behaviour: deletes are not intercepted, and related rows are cleaned up in
 * `beforeDelete`.
 */
describe('Users soft-delete', () => {
  it('uses Payload trash for soft deletes', () => {
    expect(Users.trash).toBe(true)
  })

  it('does not cancel deletes from the beforeChange hook', async () => {
    const beforeChange = (Users.hooks?.beforeChange as any[])[0]
    const result = await beforeChange({
      data: {},
      req: { user: { id: 'admin-1', role: 'super-admin' }, context: {}, payload: {} },
      operation: 'delete',
      id: 'user-123',
    })
    expect(result).not.toBe(false)
  })

  it('cleans up related records before the user is deleted', async () => {
    const deletes: any[] = []
    const beforeDelete = (Users.hooks?.beforeDelete as any[])[0]
    const req = {
      payload: {
        delete: async (args: any) => {
          deletes.push(args)
        },
      },
    }

    await beforeDelete({ id: 'user-123', req })

    expect(deletes.map((call) => call.collection)).toEqual([
      'notifications',
      'accounts',
      'payload-preferences',
    ])
  })
})
