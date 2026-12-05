import { afterEach, describe, expect, it } from 'vitest'

import { getServerSideURL } from '@/utilities/getURL'

/**
 * D10 regression: the deployment URL is concatenated with paths all over the
 * codebase (`${getServerSideURL()}/og.png`), and the env value is commonly
 * written with a trailing slash. That produced `https://host//path` in Stripe
 * checkout return URLs and Open Graph tags.
 */
describe('getServerSideURL', () => {
  const original = process.env.NEXT_PUBLIC_SERVER_URL

  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SERVER_URL
    else process.env.NEXT_PUBLIC_SERVER_URL = original
  })

  it('strips a trailing slash from the configured URL', () => {
    process.env.NEXT_PUBLIC_SERVER_URL = 'https://afnoevents.co.uk/'
    expect(getServerSideURL()).toBe('https://afnoevents.co.uk')
    expect(`${getServerSideURL()}/app/orders/99/success`).toBe(
      'https://afnoevents.co.uk/app/orders/99/success',
    )
  })

  it('leaves a URL without a trailing slash untouched', () => {
    process.env.NEXT_PUBLIC_SERVER_URL = 'http://localhost:3000'
    expect(getServerSideURL()).toBe('http://localhost:3000')
  })
})
