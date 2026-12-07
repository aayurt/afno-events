import { describe, expect, it } from 'vitest'
import { formatGBP } from '@/utilities/currency'

describe('formatGBP', () => {
  it('uses the pound sign, not the rupee sign the dashboard shipped with', () => {
    expect(formatGBP(1250)).toBe('£1,250')
    expect(formatGBP(1250)).not.toContain('₨')
  })

  it('keeps pence when the amount has them', () => {
    expect(formatGBP(37.5)).toBe('£37.50')
    expect(formatGBP(0.99)).toBe('£0.99')
  })

  it('can force pence, as the gross revenue card does', () => {
    expect(formatGBP(1250, { decimals: 2 })).toBe('£1,250.00')
    expect(formatGBP(0, { decimals: 2 })).toBe('£0.00')
  })

  it('can force whole pounds', () => {
    expect(formatGBP(1250.75, { decimals: 0 })).toBe('£1,251')
  })

  it('treats missing or nonsense amounts as zero rather than NaN', () => {
    expect(formatGBP(null)).toBe('£0')
    expect(formatGBP(undefined)).toBe('£0')
    expect(formatGBP('not money')).toBe('£0')
  })
})
