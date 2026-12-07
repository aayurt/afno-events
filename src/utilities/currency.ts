/**
 * Money in this product is pounds sterling (Stripe is charged in GBP, ticket
 * tiers are entered with a £ prefix, receipts are en-GB). One formatter so
 * every surface agrees on the symbol and the thousands separator — the
 * organiser dashboard shipped with a rupee sign, which is what this fixes.
 */
export const CURRENCY_SYMBOL = '£'

export type GBPFormatOptions = {
  /** 0 = whole pounds, 2 = always pence, 'auto' (default) = pence only when needed. */
  decimals?: 0 | 2 | 'auto'
}

export const formatGBP = (
  amount: unknown,
  { decimals = 'auto' }: GBPFormatOptions = {},
): string => {
  const value = Number(amount)
  if (!Number.isFinite(value)) return `${CURRENCY_SYMBOL}0`

  const fractionDigits = decimals === 'auto' ? (Number.isInteger(value) ? 0 : 2) : decimals

  return `${CURRENCY_SYMBOL}${value.toLocaleString('en-GB', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`
}
