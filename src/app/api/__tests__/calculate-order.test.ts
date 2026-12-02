/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from '../calculate-order/route'

// One shared client so the route and the tests see the same mocks
jest.mock('square', () => {
  const client = {
    orders: { calculate: jest.fn() },
    catalog: { batchGet: jest.fn().mockResolvedValue({ objects: [], relatedObjects: [] }) },
  }
  return {
    SquareClient: jest.fn(() => client),
    SquareEnvironment: { Production: 'production', Sandbox: 'sandbox' },
    __mockClient: client,
  }
})

jest.mock('@/lib/services/simpleCouponService', () => ({
  SimpleCouponService: { validateCoupon: jest.fn(), calculateDiscount: jest.fn(), applyCoupon: jest.fn() },
}))

describe('/api/calculate-order', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Cannot Ship items', () => {
    const mockSquareClient = require('square').__mockClient
    const catalog = {
      objects: [{ type: 'ITEM_VARIATION', id: 'VAR1', itemVariationData: { itemId: 'ITEM1', priceMoney: { amount: BigInt(30000) } } }],
      relatedObjects: [{ type: 'ITEM', id: 'ITEM1', itemData: { name: 'Black Friday Package', categories: [{ id: 'EDKJ45ODMOWSX2PFTLLAC7EL' }] } }],
    }
    const request = (fulfillmentMethod: string) => new NextRequest('http://localhost:3000/api/calculate-order', {
      method: 'POST',
      body: JSON.stringify({
        currency: 'CAD',
        items: [{ variationId: 'VAR1', quantity: 1, basePrice: 300, price: 300 }],
        locationId: 'test-location-id',
        fulfillmentMethod,
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    it('refuses shipping', async () => {
      mockSquareClient.catalog.batchGet.mockResolvedValueOnce(catalog)
      const response = await POST(request('shipping'))
      expect(response.status).toBe(400)
      expect((await response.json()).error).toContain("Black Friday Package can't be shipped")
      expect(mockSquareClient.orders.calculate).not.toHaveBeenCalled()
    })

    it('allows pickup', async () => {
      mockSquareClient.catalog.batchGet.mockResolvedValue(catalog)
      mockSquareClient.orders.calculate.mockResolvedValue({ order: { totalMoney: { amount: BigInt(30000) } } })
      const response = await POST(request('pickup'))
      expect(response.status).toBe(200)
      mockSquareClient.catalog.batchGet.mockResolvedValue({ objects: [], relatedObjects: [] })
    })
  })

  describe('Price Validation', () => {
    it('should reject items without basePrice or price', async () => {
      const requestBody = {
        currency: 'CAD',
        items: [
          {
            variationId: 'test-variation-id',
            quantity: 1,
            // Missing basePrice and price
          }
        ],
        locationId: 'test-location-id'
      }

      const request = new NextRequest('http://localhost:3000/api/calculate-order', {
        method: 'POST',
        body: JSON.stringify(requestBody),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('missing valid price data')
    })

    it('should reject items with zero or negative prices', async () => {
      const requestBody = {
        currency: 'CAD',
        items: [
          {
            variationId: 'test-variation-id',
            quantity: 1,
            basePrice: 0,
            price: 0
          }
        ],
        locationId: 'test-location-id'
      }

      const request = new NextRequest('http://localhost:3000/api/calculate-order', {
        method: 'POST',
        body: JSON.stringify(requestBody),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('missing valid price data')
    })

    it('should accept items with valid prices', async () => {
      // Mock successful Square response
      const mockSquareClient = require('square').__mockClient
      mockSquareClient.orders.calculate.mockResolvedValue({
        order: {
          lineItems: [
            {
              catalogObjectId: 'test-variation-id',
              quantity: '1',
              basePriceMoney: { amount: '2000', currency: 'CAD' },
              grossSalesMoney: { amount: '2000', currency: 'CAD' }
            }
          ],
          totalMoney: { amount: '2000', currency: 'CAD' }
        }
      })

      const requestBody = {
        currency: 'CAD',
        items: [
          {
            variationId: 'test-variation-id',
            quantity: 1,
            basePrice: 20,
            price: 20
          }
        ],
        locationId: 'test-location-id'
      }

      const request = new NextRequest('http://localhost:3000/api/calculate-order', {
        method: 'POST',
        body: JSON.stringify(requestBody),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)

      expect(response.status).toBe(200)
    })
  })

  describe('Response Structure', () => {
    it('should return order with lineItems for subtotal calculation', async () => {
      const mockSquareClient = require('square').__mockClient
      mockSquareClient.orders.calculate.mockResolvedValue({
        order: {
          lineItems: [
            {
              catalogObjectId: 'test-variation-id',
              quantity: '1',
              basePriceMoney: { amount: '2000', currency: 'CAD' },
              grossSalesMoney: { amount: '2000', currency: 'CAD' }
            }
          ],
          totalMoney: { amount: '2000', currency: 'CAD' },
          totalDiscountMoney: { amount: '0', currency: 'CAD' }
        }
      })

      const requestBody = {
        currency: 'CAD',
        items: [
          {
            variationId: 'test-variation-id',
            quantity: 1,
            basePrice: 20,
            price: 20
          }
        ],
        locationId: 'test-location-id'
      }

      const request = new NextRequest('http://localhost:3000/api/calculate-order', {
        method: 'POST',
        body: JSON.stringify(requestBody),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.order.lineItems).toBeDefined()
      expect(data.order.lineItems[0].basePriceMoney).toBeDefined()
      expect(data.order.lineItems[0].basePriceMoney.amount).toBe('2000')
    })

    it('prices lines from the Square catalog, not the price saved in the cart', async () => {
      // A stale cart price made the shown total (and the Afterpay amount) differ from the charge
      const mockSquareClient = require('square').__mockClient
      mockSquareClient.orders.calculate.mockResolvedValue({ order: { lineItems: [], totalMoney: { amount: '0', currency: 'CAD' } } })

      const request = new NextRequest('http://localhost:3000/api/calculate-order', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'CAD',
          items: [{ variationId: 'test-variation-id', quantity: 1, basePrice: 99, price: 99 }],
          locationId: 'test-location-id',
        }),
        headers: { 'Content-Type': 'application/json' },
      })

      await POST(request)

      const { order } = mockSquareClient.orders.calculate.mock.calls[0][0]
      expect(order.lineItems[0]).toEqual({ catalogObjectId: 'test-variation-id', quantity: '1' })
    })
  })
})
