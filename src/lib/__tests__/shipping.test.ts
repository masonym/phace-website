import { activeFreeShippingPromo, shippingCents } from '@/lib/utils/shipping'

jest.mock('@/lib/config/storeConfig', () => ({
  SHIPPING_FLAT_RATE_CENTS: 2500,
  FREE_SHIPPING_PROMO: { label: 'Test Free Shipping', startDate: '2026-12-01', endDate: '2026-12-01' },
}))

describe('shipping', () => {
  it('is free from midnight to midnight clinic time (UTC-7) on promo days', () => {
    expect(shippingCents(new Date('2026-12-01T07:00:00Z'))).toBe(0) // 00:00 clinic
    expect(shippingCents(new Date('2026-12-02T06:59:59Z'))).toBe(0) // 23:59:59 clinic
    expect(activeFreeShippingPromo(new Date('2026-12-01T20:00:00Z'))?.label).toBe('Test Free Shipping')
  })

  it('charges the flat rate outside the promo', () => {
    expect(shippingCents(new Date('2026-12-01T06:59:59Z'))).toBe(2500) // Nov 30 23:59:59 clinic
    expect(shippingCents(new Date('2026-12-02T07:00:00Z'))).toBe(2500) // Dec 2 00:00 clinic
    expect(activeFreeShippingPromo(new Date('2026-12-02T07:00:00Z'))).toBeNull()
  })
})
