/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from '../square-payment/route'
import { SimpleCouponService } from '@/lib/services/simpleCouponService'
import { EmailService } from '@/lib/services/emailService'

// One shared client so the route and the tests see the same mocks
jest.mock('square', () => {
  const client = {
    orders: { create: jest.fn(), calculate: jest.fn() },
    payments: { create: jest.fn() },
    customers: { create: jest.fn() },
    catalog: { batchGet: jest.fn() },
  }
  return {
    SquareClient: jest.fn(() => client),
    SquareEnvironment: { Production: 'production', Sandbox: 'sandbox' },
    __mockClient: client,
  }
})

jest.mock('@/lib/services/emailService', () => ({
  EmailService: {
    sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
    sendNewOrderAlert: jest.fn().mockResolvedValue(undefined),
  },
}))

jest.mock('@/lib/services/simpleCouponService', () => ({
  SimpleCouponService: {
    validateCoupon: jest.fn(),
    calculateDiscount: jest.fn((coupon: { type: string; value: number }, total: number) =>
      coupon.type === 'PERCENTAGE' ? total * (coupon.value / 100) : Math.min(coupon.value, total)
    ),
    applyCoupon: jest.fn().mockResolvedValue(true),
  },
}))

const mockClient = require('square').__mockClient

// Pin shipping to the flat rate so tests don't depend on whether a free shipping promo is running today
jest.mock('@/lib/utils/shipping', () => ({
  ...jest.requireActual('@/lib/utils/shipping'),
  shippingCents: jest.fn(() => 2500),
}))
const { shippingCents } = require('@/lib/utils/shipping')

const address = {
  name: 'John Doe',
  email: 'john@example.com',
  phone: '6045551234',
  street: '123 Test St',
  city: 'Test City',
  state: 'BC',
  zipCode: 'A1A 1A1',
  country: 'CA',
}

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost:3000/api/square-payment', {
    method: 'POST',
    body: JSON.stringify({
      sourceId: 'test-source-id',
      currency: 'CAD',
      items: [{ variationId: 'VAR1', quantity: 1, basePrice: 20, price: 20 }],
      shippingAddress: address,
      locationId: 'test-location-id',
      fulfillmentMethod: 'pickup',
      ...body,
    }),
    headers: { 'Content-Type': 'application/json' },
  })
}

const CANNOT_SHIP = 'EDKJ45ODMOWSX2PFTLLAC7EL'

function catalogWith(variations: { id: string; cents: number; itemId: string; categories?: string[]; name?: string }[]) {
  return {
    objects: variations.map((v) => ({
      type: 'ITEM_VARIATION',
      id: v.id,
      itemVariationData: { itemId: v.itemId, priceMoney: { amount: BigInt(v.cents), currency: 'CAD' } },
    })),
    relatedObjects: variations.map((v) => ({
      type: 'ITEM',
      id: v.itemId,
      itemData: { name: v.name, categories: (v.categories ?? []).map((id) => ({ id })) },
    })),
  }
}

describe('/api/square-payment', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    delete process.env.B2G1_PROMO_CATEGORY_ID
    delete process.env.NEXT_PUBLIC_B2G1_PROMO_CATEGORY_ID
    mockClient.orders.create.mockResolvedValue({
      order: { id: 'test-order-id', totalMoney: { amount: BigInt(2000), currency: 'CAD' }, lineItems: [] },
    })
    mockClient.customers.create.mockResolvedValue({ customer: { id: 'cust-1' } })
    mockClient.payments.create.mockResolvedValue({ payment: { id: 'pay-1', status: 'COMPLETED' } })
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([{ id: 'VAR1', cents: 2000, itemId: 'ITEM1' }]))
  })

  it('creates a pickup fulfillment', async () => {
    const response = await POST(makeRequest({ fulfillmentMethod: 'pickup' }))
    expect(response.status).toBe(200)

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.fulfillments[0]).toEqual(expect.objectContaining({
      type: 'PICKUP',
      pickupDetails: expect.objectContaining({ recipient: { displayName: 'John Doe' } }),
    }))
    expect(order.serviceCharges).toBeUndefined()
  })

  it('creates a shipping fulfillment with the flat shipping charge', async () => {
    const response = await POST(makeRequest({ fulfillmentMethod: 'shipping' }))
    expect(response.status).toBe(200)

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.fulfillments[0].type).toBe('SHIPMENT')
    expect(order.fulfillments[0].shipmentDetails.recipient.address.addressLine1).toBe('123 Test St')
    expect(order.serviceCharges[0].amountMoney.amount).toBe(BigInt(2500))
  })

  it('refuses to ship an order holding a Cannot Ship item, before charging anything', async () => {
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([
      { id: 'VAR1', cents: 2000, itemId: 'ITEM1', name: 'Lip Balm' },
      { id: 'VAR2', cents: 30000, itemId: 'ITEM2', name: 'Black Friday Package', categories: ['BF', CANNOT_SHIP] },
    ]))
    const response = await POST(makeRequest({
      fulfillmentMethod: 'shipping',
      items: [
        { variationId: 'VAR1', quantity: 1, basePrice: 20, price: 20 },
        { variationId: 'VAR2', quantity: 1, basePrice: 300, price: 300 },
      ],
    }))
    expect(response.status).toBe(400)
    const data = await response.json()
    expect(data.error).toContain('Black Friday Package')
    expect(data.error).not.toContain('Lip Balm')
    expect(mockClient.orders.create).not.toHaveBeenCalled()
    expect(mockClient.payments.create).not.toHaveBeenCalled()
  })

  it('takes a pickup order holding a Cannot Ship item', async () => {
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([
      { id: 'VAR1', cents: 2000, itemId: 'ITEM1', name: 'Black Friday Package', categories: [CANNOT_SHIP] },
    ]))
    const response = await POST(makeRequest({ fulfillmentMethod: 'pickup' }))
    expect(response.status).toBe(200)
    expect(mockClient.payments.create).toHaveBeenCalled()
  })

  it('leaves off the shipping charge during a free shipping promo', async () => {
    shippingCents.mockReturnValueOnce(0)
    const response = await POST(makeRequest({ fulfillmentMethod: 'shipping' }))
    expect(response.status).toBe(200)

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.fulfillments[0].type).toBe('SHIPMENT')
    expect(order.serviceCharges).toBeUndefined()
    expect((EmailService.sendOrderConfirmation as jest.Mock).mock.calls[0][0].shippingFormatted).toBe('Free')
  })

  it('charges the amount Square calculated, not one from the browser', async () => {
    await POST(makeRequest({ amount: 1 }))
    expect(mockClient.payments.create.mock.calls[0][0].amountMoney.amount).toBe(BigInt(2000))
  })

  it('ignores a discount amount sent by the browser', async () => {
    ;(SimpleCouponService.validateCoupon as jest.Mock).mockResolvedValue(null)

    await POST(makeRequest({
      discount: { code: 'FAKE', name: 'Fake', discountAmount: 19.99 },
    }))

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.discounts).toBeUndefined()
    expect(SimpleCouponService.applyCoupon).not.toHaveBeenCalled()
  })

  it('applies a valid coupon using catalog prices and counts the use', async () => {
    ;(SimpleCouponService.validateCoupon as jest.Mock).mockResolvedValue({
      code: 'SAVE10', name: '10% off', type: 'PERCENTAGE', value: 10,
    })

    await POST(makeRequest({
      items: [{ variationId: 'VAR1', quantity: 2, basePrice: 1, price: 1 }],
      // A tampered amount must not matter; 10% of 2 x $20 is $4
      discount: { code: 'SAVE10', name: '10% off', discountAmount: 500 },
    }))

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.discounts[0].amountMoney.amount).toBe(BigInt(400))
    expect(SimpleCouponService.applyCoupon).toHaveBeenCalledWith('SAVE10')
  })

  it('limits a category coupon to items in that category', async () => {
    ;(SimpleCouponService.validateCoupon as jest.Mock).mockResolvedValue({
      code: 'PALM', name: 'Palm Springs', type: 'PERCENTAGE', value: 20, categoryIds: ['PHAE'],
    })
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([
      { id: 'A', cents: 5000, itemId: 'IA', categories: ['PHAE'] },
      { id: 'B', cents: 3000, itemId: 'IB', categories: ['OTHER'] },
    ]))

    await POST(makeRequest({
      items: ['A', 'B'].map((id) => ({ variationId: id, quantity: 1, price: 1 })),
      discount: { code: 'PALM' },
    }))

    const { order } = mockClient.orders.create.mock.calls[0][0]
    // 20% of the $50 Phae item only
    expect(order.discounts[0].amountMoney.amount).toBe(BigInt(1000))
    expect(SimpleCouponService.applyCoupon).toHaveBeenCalledWith('PALM')
  })

  it('does not use up a category coupon when nothing in the cart qualifies', async () => {
    ;(SimpleCouponService.validateCoupon as jest.Mock).mockResolvedValue({
      code: 'PALM', name: 'Palm Springs', type: 'FIXED_AMOUNT', value: 10, categoryIds: ['PHAE'],
    })
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([
      { id: 'B', cents: 3000, itemId: 'IB', categories: ['OTHER'] },
    ]))

    await POST(makeRequest({
      items: [{ variationId: 'B', quantity: 1, price: 1 }],
      discount: { code: 'PALM' },
    }))

    const { order } = mockClient.orders.create.mock.calls[0][0]
    expect(order.discounts).toBeUndefined()
    expect(SimpleCouponService.applyCoupon).not.toHaveBeenCalled()
  })

  it('applies buy 2 get 1 free to qualifying items only', async () => {
    process.env.B2G1_PROMO_CATEGORY_ID = 'PROMO'
    mockClient.catalog.batchGet.mockResolvedValue(catalogWith([
      { id: 'A', cents: 3000, itemId: 'IA', categories: ['PROMO'] },
      { id: 'B', cents: 2000, itemId: 'IB', categories: ['PROMO'] },
      { id: 'C', cents: 1000, itemId: 'IC', categories: ['PROMO'] },
      { id: 'D', cents: 500, itemId: 'ID', categories: ['OTHER'] },
    ]))

    await POST(makeRequest({
      items: ['A', 'B', 'C', 'D'].map((id) => ({ variationId: id, quantity: 1, price: 1 })),
    }))

    const { order } = mockClient.orders.create.mock.calls[0][0]
    // Cheapest qualifying item (C, $10) is free; D isn't in the promo
    expect(order.discounts[0].amountMoney.amount).toBe(BigInt(1000))
    expect(order.discounts[0].name).toContain('Buy 2 Get 1 Free')
  })

  it('takes a pickup card payment without an address', async () => {
    const response = await POST(makeRequest({
      fulfillmentMethod: 'pickup',
      shippingAddress: { ...address, street: '', city: '', state: '', zipCode: '' },
    }))
    expect(response.status).toBe(200)
    expect(mockClient.customers.create.mock.calls[0][0].address).toBeUndefined()
    expect(mockClient.payments.create.mock.calls[0][0].shippingAddress).toBeUndefined()
  })

  it('alerts the shop about a new shipping order', async () => {
    const response = await POST(makeRequest({ fulfillmentMethod: 'shipping' }))
    expect(response.status).toBe(200)

    expect(EmailService.sendNewOrderAlert).toHaveBeenCalledWith(expect.objectContaining({
      orderId: 'test-order-id',
      customerName: 'John Doe',
      customerEmail: 'john@example.com',
      customerPhone: '6045551234',
      fulfillmentMethod: 'shipping',
      shippingAddress: expect.objectContaining({ street: '123 Test St' }),
    }))
  })

  it('shows email totals that add up: subtotal before discount and tax, plus shipping', async () => {
    // $56 item, $11.20 off, $5.38 tax, $25 shipping = $75.18
    mockClient.orders.create.mockResolvedValue({
      order: {
        id: 'test-order-id',
        lineItems: [{
          name: 'Serum', quantity: '1',
          grossSalesMoney: { amount: BigInt(5600) },
          totalMoney: { amount: BigInt(5018) },
        }],
        totalDiscountMoney: { amount: BigInt(1120) },
        totalTaxMoney: { amount: BigInt(538) },
        totalServiceChargeMoney: { amount: BigInt(2500) },
        totalMoney: { amount: BigInt(7518) },
      },
    })

    await POST(makeRequest({ fulfillmentMethod: 'shipping' }))

    expect(EmailService.sendOrderConfirmation).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ totalFormatted: '$56.00 CAD' })],
      subtotalFormatted: '$56.00 CAD',
      discountFormatted: '$11.20 CAD',
      shippingFormatted: '$25.00 CAD',
      taxFormatted: '$5.38 CAD',
      totalFormatted: '$75.18 CAD',
    }))
  })

  it('completes the order when an email fails to send', async () => {
    jest.mocked(EmailService.sendNewOrderAlert).mockRejectedValueOnce(new Error('SES down'))
    jest.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(makeRequest({}))
    expect(response.status).toBe(200)
    expect(EmailService.sendOrderConfirmation).toHaveBeenCalled()
  })

  it('logs the Square decline details when a payment fails', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockClient.payments.create.mockRejectedValue({
      message: 'Square error',
      body: {
        errors: [{ code: 'GENERIC_DECLINE', category: 'PAYMENT_METHOD_ERROR', detail: "Authorization error: 'GENERIC_DECLINE'" }],
        payment: { id: 'pay-failed', status: 'FAILED' },
      },
    })

    const response = await POST(makeRequest({ paymentMethod: 'afterpay', amount: 2000 }))
    expect(response.status).toBe(500)

    const call = errorSpy.mock.calls.find(([tag]) => tag === '[Square Payment Error]')
    expect(JSON.parse(call![1])).toEqual(expect.objectContaining({
      stage: 'payment',
      paymentMethod: 'afterpay',
      approvedAmountCents: 2000,
      orderTotalCents: 2000,
      paymentId: 'pay-failed',
      paymentStatus: 'FAILED',
      errors: [expect.objectContaining({ code: 'GENERIC_DECLINE' })],
    }))
    // No customer details in the log
    expect(call![1]).not.toContain('john@example.com')
    errorSpy.mockRestore()
  })
})
