import { Resend } from 'resend'
import { renderEventApprovalEmailHtml, EventApprovalEmailProps } from './templates/EventApproval'

/**
 * Event review emails.
 *
 * Deliberately separate from `src/emails/index.ts`: the barrel imports the
 * newsletter unsubscribe route (for its token helper), which pulls in the
 * Payload config at import time. Keeping this module dependency-light means the
 * Events collection (and its unit tests) can email reviewers without booting
 * the whole Payload config.
 */

export const ADMIN_NOTIFICATION_EMAILS = [
  'nepalesebros@gmail.com',
  'mr.shusangrg@outlook.com',
]

export const PLATFORM_SELF_NOTIFICATION_EMAIL = 'afnoapplication@gmail.com'

export const EMAIL_SENDER_INFO = 'Afno Events <info@afnoevents.co.uk>'

let resendInstance: Resend | null = null

function getResend(): Resend {
  if (!resendInstance) {
    const key = process.env.RESEND_API_KEY || ''
    if (!key) {
      console.warn('⚠️ RESEND_API_KEY is not set in environment variables.')
    }
    resendInstance = new Resend(key)
  }
  return resendInstance
}

/**
 * 5. Send Event Approval Emails:
 *    - To Admin reviewers (nepalesebros@gmail.com, mr.shusangrg@outlook.com)
 *    - To Platform self-inbox (afnoapplication@gmail.com) via info@afnoevents.co.uk
 *    - To Organiser/submitter (confirmation that review is pending)
 */
export async function sendEventApprovalEmails(
  organiserEmail: string,
  props: Omit<EventApprovalEmailProps, 'type'>,
) {
  const resend = getResend()

  const adminHtml = renderEventApprovalEmailHtml({
    ...props,
    type: 'admin_alert',
  })

  const organiserHtml = renderEventApprovalEmailHtml({
    ...props,
    type: 'self_receipt',
  })

  const sendPromises: Promise<any>[] = []

  // 1. Send alert to Admins + Platform self (afnoapplication@gmail.com)
  const adminRecipients = Array.from(
    new Set([...ADMIN_NOTIFICATION_EMAILS, PLATFORM_SELF_NOTIFICATION_EMAIL]),
  )

  sendPromises.push(
    resend.emails
      .send({
        from: EMAIL_SENDER_INFO, // sends from info@afnoevents.co.uk
        to: adminRecipients,
        subject: `🚨 Action Required: New Event Submitted for Review — "${props.eventTitle}" (${props.organisationName})`,
        html: adminHtml,
      })
      .catch((err) => console.error('Failed sending admin approval email:', err)),
  )

  // 2. Send receipt to the submitter (if valid email provided)
  if (organiserEmail && organiserEmail.includes('@')) {
    sendPromises.push(
      resend.emails
        .send({
          from: EMAIL_SENDER_INFO,
          to: [organiserEmail],
          subject: `Submission Received: "${props.eventTitle}" is Pending Review — Afno Events`,
          html: organiserHtml,
        })
        .catch((err) => console.error('Failed sending organiser submission receipt email:', err)),
    )
  }

  await Promise.allSettled(sendPromises)
}
