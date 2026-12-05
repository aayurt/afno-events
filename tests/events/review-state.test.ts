import { describe, expect, it } from 'vitest'

import { organiserSaveStatus } from '@/utilities/reviewState'

/**
 * D1b regression: saving an event through the organiser API used to overwrite
 * `approvalStatus` with `draft` on every save, which erased a rejection (and
 * pulled submissions out of the review queue). Only an explicit publish action
 * may (re)submit an event for review.
 */
describe('organiserSaveStatus', () => {
  it('submits for review when the organiser asks to publish', () => {
    expect(organiserSaveStatus('draft', true)).toBe('pending_review')
    expect(organiserSaveStatus('rejected', true)).toBe('pending_review')
    expect(organiserSaveStatus('pending_review', true)).toBe('pending_review')
    expect(organiserSaveStatus(undefined, true)).toBe('pending_review')
  })

  it('keeps a rejection when the organiser only edits the details', () => {
    expect(organiserSaveStatus('rejected', false)).toBe('rejected')
  })

  it('keeps a submission in the review queue when it is edited', () => {
    expect(organiserSaveStatus('pending_review', false)).toBe('pending_review')
  })

  it('falls back to draft for a never-submitted event', () => {
    expect(organiserSaveStatus('draft', false)).toBe('draft')
    expect(organiserSaveStatus(undefined, false)).toBe('draft')
    expect(organiserSaveStatus(null, false)).toBe('draft')
  })
})
