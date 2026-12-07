/**
 * The link an organiser supplies when tickets are sold elsewhere. People paste
 * "eventbrite.co.uk/e/xyz" as often as they paste a full URL, so a missing
 * scheme is repaired rather than rejected — but anything that is not http(s)
 * (javascript:, data:, a phone number) is refused, because this value is
 * rendered straight into an anchor on a public page.
 */
export type TicketLinkResult = { ok: true; url: string } | { ok: false; error: string }

export const parseTicketLink = (raw: unknown): TicketLinkResult => {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) {
    return { ok: false, error: 'Add the link where people buy tickets.' }
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`

  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return { ok: false, error: 'That does not look like a link — check the address.' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'The ticket link must start with http:// or https://.' }
  }

  if (!parsed.hostname.includes('.')) {
    return { ok: false, error: 'That does not look like a link — check the address.' }
  }

  return { ok: true, url: parsed.toString() }
}

/** "eventbrite.co.uk" — for "Tickets are sold by …" copy. */
export const ticketLinkHost = (url: string | null | undefined): string => {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return (url.replace(/^https?:\/\//, '').split('/')[0] || '').replace(/^www\./, '')
  }
}
