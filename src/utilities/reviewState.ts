/**
 * Approval-state rules shared by the organiser API routes and the Events
 * beforeChange hook, so both write the same status for the same user action.
 */

export type ApprovalStatus = 'draft' | 'pending_review' | 'approved' | 'rejected'

/**
 * Status to store when somebody who cannot publish on their own authority
 * (an organiser under an unverified organisation) saves an event.
 *
 * `requestedPublish` means the save was an explicit publish/submit action.
 * Otherwise the edit must leave the review state alone: re-saving a rejected
 * event must not erase the reviewer's decision, and re-saving a submission that
 * is waiting for review must not silently pull it out of the queue.
 */
export function organiserSaveStatus(
  previous: string | null | undefined,
  requestedPublish: boolean,
): ApprovalStatus {
  if (requestedPublish) return 'pending_review'
  if (previous === 'rejected' || previous === 'pending_review') return previous
  return 'draft'
}
