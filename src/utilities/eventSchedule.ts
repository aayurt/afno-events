/**
 * Sanity checks for an event's schedule.
 *
 * Events are written from three places — the organiser form, the Payload admin
 * panel, and the REST/local API — so the check lives here as a pure function
 * and is called from the collection hook, which every writer goes through.
 *
 * It exists because a production event was saved with a start date in the year
 * 1483. Nothing objected: the field is just a timestamp, so a mistyped year was
 * accepted, the event sorted itself into the fifteenth century, and it vanished
 * from every listing. Nothing on the platform should be able to store a date
 * that no human meant.
 */

export const EARLIEST_EVENT_YEAR = 2000
export const MAX_YEARS_AHEAD = 10
export const MAX_EVENT_DAYS = 60

export type ScheduleField = 'startDatetime' | 'endDatetime'

export type ScheduleIssue = {
  field: ScheduleField
  message: string
}

export type ScheduleInput = {
  start?: unknown
  end?: unknown
  /** Injectable for tests. */
  now?: Date
}

const parse = (value: unknown): Date | null => {
  if (value == null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const days = (from: number, to: number) => Math.round((to - from) / 86_400_000)

/**
 * Returns every problem with the schedule — empty array means it is fine.
 * Callers usually surface the first issue.
 */
export const scheduleIssues = ({
  start,
  end,
  now = new Date(),
}: ScheduleInput): ScheduleIssue[] => {
  const issues: ScheduleIssue[] = []

  const startAt = parse(start)
  if (start == null || start === '') {
    issues.push({
      field: 'startDatetime',
      message: 'An event needs a start date and time.',
    })
    return issues
  }

  if (!startAt) {
    issues.push({
      field: 'startDatetime',
      message: 'That start date is not a date we can read — please pick it again.',
    })
    return issues
  }

  const startYear = startAt.getUTCFullYear()
  if (startYear < EARLIEST_EVENT_YEAR) {
    issues.push({
      field: 'startDatetime',
      message: `The start date reads as the year ${startYear} — that looks like a typo. Events must start in ${EARLIEST_EVENT_YEAR} or later.`,
    })
  } else if (startYear > now.getUTCFullYear() + MAX_YEARS_AHEAD) {
    issues.push({
      field: 'startDatetime',
      message: `The start date reads as ${startYear}, more than ${MAX_YEARS_AHEAD} years away. Check the year before saving.`,
    })
  }

  const endAt = parse(end)
  if (!endAt) {
    if (end != null && end !== '') {
      issues.push({
        field: 'endDatetime',
        message: 'That end date is not a date we can read — please pick it again.',
      })
    }
    return issues
  }

  const endYear = endAt.getUTCFullYear()
  if (endYear < EARLIEST_EVENT_YEAR) {
    issues.push({
      field: 'endDatetime',
      message: `The end date reads as the year ${endYear} — that looks like a typo.`,
    })
  } else if (endYear > now.getUTCFullYear() + MAX_YEARS_AHEAD) {
    issues.push({
      field: 'endDatetime',
      message: `The end date reads as ${endYear}, more than ${MAX_YEARS_AHEAD} years away. Check the year before saving.`,
    })
  }

  if (endAt.getTime() < startAt.getTime()) {
    issues.push({
      field: 'endDatetime',
      message: 'The event ends before it starts — check the dates.',
    })
    return issues
  }

  const length = days(startAt.getTime(), endAt.getTime())
  if (length > MAX_EVENT_DAYS) {
    issues.push({
      field: 'endDatetime',
      message: `The event would run for ${length} days. Events are capped at ${MAX_EVENT_DAYS} days — check the end date.`,
    })
  }

  return issues
}

/** Convenience for callers that only want the first human-readable problem. */
export const firstScheduleIssue = (input: ScheduleInput): ScheduleIssue | null =>
  scheduleIssues(input)[0] ?? null
