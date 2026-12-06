import { describe, expect, it } from 'vitest'
import { applyModeratorDraftRules } from '@/collections/Events/moderatorRules'

const draftDoc = { approvalStatus: 'draft', enabled: false }
const pendingDoc = { approvalStatus: 'pending_review', enabled: false }
const approvedDoc = { approvalStatus: 'approved', enabled: true }
const rejectedDoc = { approvalStatus: 'rejected', enabled: false }

describe('moderator draft rules', () => {
  it('forces new events to draft and disabled', () => {
    const data: any = {}
    applyModeratorDraftRules({ data, operation: 'create' })
    expect(data.approvalStatus).toBe('draft')
    expect(data.enabled).toBe(false)
  })

  it('ignores a moderator request to create an approved/live event', () => {
    const data: any = { approvalStatus: 'approved', enabled: true }
    applyModeratorDraftRules({ data, operation: 'create' })
    expect(data.approvalStatus).toBe('draft')
    expect(data.enabled).toBe(false)
  })

  it('turns an attempted approval into a submit-for-review', () => {
    const data: any = { approvalStatus: 'approved' }
    applyModeratorDraftRules({ data, operation: 'update', originalDoc: draftDoc })
    expect(data.approvalStatus).toBe('pending_review')
    expect(data.enabled).toBe(false)
  })

  it('never persists enabled=true', () => {
    const data: any = { enabled: true }
    applyModeratorDraftRules({ data, operation: 'update', originalDoc: draftDoc })
    expect(data.enabled).toBe(false)
    expect(data.approvalStatus).toBe('draft')
  })

  it('keeps an explicit submit or draft transition', () => {
    const submit: any = { approvalStatus: 'pending_review' }
    applyModeratorDraftRules({ data: submit, operation: 'update', originalDoc: draftDoc })
    expect(submit.approvalStatus).toBe('pending_review')

    const back: any = { approvalStatus: 'draft' }
    applyModeratorDraftRules({ data: back, operation: 'update', originalDoc: pendingDoc })
    expect(back.approvalStatus).toBe('draft')
  })

  it('keeps a submission in review on an ordinary edit', () => {
    const data: any = { title: 'Updated title' }
    applyModeratorDraftRules({ data, operation: 'update', originalDoc: pendingDoc })
    expect(data.approvalStatus).toBe('pending_review')
    expect(data.enabled).toBe(false)
  })

  it('sends a rejected event back to draft so it can be revised', () => {
    const data: any = { title: 'Revised' }
    applyModeratorDraftRules({ data, operation: 'update', originalDoc: rejectedDoc })
    expect(data.approvalStatus).toBe('draft')
    expect(data.enabled).toBe(false)
  })

  it('refuses to edit a live event', () => {
    expect(() =>
      applyModeratorDraftRules({
        data: { title: 'sneaky' },
        operation: 'update',
        originalDoc: approvedDoc,
      }),
    ).toThrowError(/Live events/)
  })

  it('lets a moderator repair an approved event that was never switched on', () => {
    // A typo'd date approved by mistake: still unpublished, so a moderator can
    // fix it — but the review covered content that has now changed, so the save
    // goes back to review and stays offline.
    const data: any = { startDatetime: '2027-12-24T22:00:00.000Z' }

    applyModeratorDraftRules({
      data,
      operation: 'update',
      originalDoc: { approvalStatus: 'approved', enabled: false },
    })

    expect(data.approvalStatus).toBe('pending_review')
    expect(data.enabled).toBe(false)
  })

  it('keeps a repair offline even if the payload asks for publication', () => {
    const data: any = { enabled: true, approvalStatus: 'approved' }

    applyModeratorDraftRules({
      data,
      operation: 'update',
      originalDoc: { approvalStatus: 'approved', enabled: false },
    })

    expect(data.enabled).toBe(false)
    expect(data.approvalStatus).toBe('pending_review')
  })
})
