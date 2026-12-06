import { APIError } from 'payload'

/**
 * Draft-only authoring rules for the global `moderator` role.
 *
 * Moderators can create, edit and delete unpublished events, but can never
 * publish them: every write is forced to `enabled: false`, and a request to
 * mark an event `approved` (or to reject one) is treated as "submit for
 * review". A super-admin reviews `pending_review` events and publishes them.
 *
 * Kept as a pure function (no Payload request objects) so the state machine can
 * be unit-tested directly — see `tests/roles/moderator-drafts.test.ts`.
 */

export type ModeratorEventWriteArgs = {
  data: Record<string, any>
  originalDoc?: Record<string, any> | null
  operation: 'create' | 'update'
}

export const applyModeratorDraftRules = ({
  data,
  originalDoc,
  operation,
}: ModeratorEventWriteArgs): void => {
  if (operation === 'create') {
    data.approvalStatus = 'draft'
    data.enabled = false
    return
  }

  const current = (originalDoc?.approvalStatus as string | undefined) ?? 'draft'

  // Live events are locked: a moderator may not touch anything already on sale.
  // (Access control already blocks this, this is the hard guard.)
  if (current === 'approved' && originalDoc?.enabled === true) {
    throw new APIError('Live events can only be edited by a platform admin.', 403)
  }

  // Approved but never switched on — a mistake caught before release (a typo'd
  // date, say). Let a moderator repair it, and send it back for review: the
  // review covered content that has now changed.
  if (current === 'approved') {
    data.enabled = false
    data.approvalStatus = 'pending_review'
    return
  }

  // Never persist a publish flag, whatever the payload contained.
  data.enabled = false

  const requested = data.approvalStatus as string | undefined

  if (requested === 'approved' || requested === 'rejected') {
    // Approving/rejecting is a reviewer decision; treat the attempt as a submit.
    data.approvalStatus = 'pending_review'
    return
  }

  if (requested === 'draft' || requested === 'pending_review') {
    data.approvalStatus = requested
    return
  }

  // No explicit transition in this write: keep a submission in review, and
  // send a rejected event back to draft so it can be revised and resubmitted.
  data.approvalStatus = current === 'pending_review' ? 'pending_review' : 'draft'
}
