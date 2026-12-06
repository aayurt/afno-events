import { describe, expect, it } from 'vitest'
import { firstScheduleIssue, scheduleIssues } from '@/utilities/eventSchedule'

const now = new Date('2026-12-07T00:00:00.000Z')

describe('event schedule sanity', () => {
  it('accepts a normal evening event', () => {
    expect(
      scheduleIssues({
        start: '2026-12-24T22:00:00.000Z',
        end: '2026-12-25T03:00:00.000Z',
        now,
      }),
    ).toEqual([])
  })

  it('rejects the production 1483 timestamp', () => {
    // The exact pair that shipped to production: a mistyped year saved cleanly
    // and the event quietly fell out of every listing.
    const issue = firstScheduleIssue({
      start: '1483-01-24T22:01:15.000Z',
      end: '1483-12-25T03:01:15.000Z',
      now,
    })

    expect(issue?.field).toBe('startDatetime')
    expect(issue?.message).toContain('1483')
    expect(issue?.message).toMatch(/typo/)
  })

  it('rejects a year more than a decade out', () => {
    const issue = firstScheduleIssue({
      start: '2040-06-01T19:00:00.000Z',
      end: '2040-06-01T23:00:00.000Z',
      now,
    })

    expect(issue?.field).toBe('startDatetime')
    expect(issue?.message).toContain('2040')
  })

  it('rejects an end before the start', () => {
    const issue = firstScheduleIssue({
      start: '2026-12-24T22:00:00.000Z',
      end: '2026-12-24T20:00:00.000Z',
      now,
    })

    expect(issue?.message).toMatch(/ends before it starts/)
  })

  it('rejects a run longer than 60 days', () => {
    const issue = firstScheduleIssue({
      start: '2027-01-01T10:00:00.000Z',
      end: '2027-04-01T10:00:00.000Z',
      now,
    })

    expect(issue?.message).toMatch(/90 days/)
  })

  it('asks for a start date when the event has none', () => {
    expect(firstScheduleIssue({ start: null, end: null, now })?.field).toBe('startDatetime')
  })

  it('rejects an unreadable date rather than guessing', () => {
    const issue = firstScheduleIssue({ start: '24/12/2026 10pm', end: null, now })
    expect(issue?.message).toMatch(/not a date we can read/)
  })

  it('allows an event with no end date', () => {
    expect(scheduleIssues({ start: '2026-12-24T22:00:00.000Z', end: null, now })).toEqual([])
  })

  it('allows a past event, so history stays editable', () => {
    expect(
      scheduleIssues({ start: '2024-03-01T19:00:00.000Z', end: '2024-03-01T23:00:00.000Z', now }),
    ).toEqual([])
  })
})
