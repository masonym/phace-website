/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from '../checkout-log/route'

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/checkout-log', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('/api/checkout-log', () => {
  let errorSpy: jest.SpyInstance

  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => errorSpy.mockRestore())

  it('logs an Afterpay tokenize failure with only whitelisted fields', async () => {
    const response = await POST(makeRequest({
      stage: 'afterpay-tokenize',
      paymentMethod: 'afterpay',
      status: 'Error',
      fulfillmentMethod: 'pickup',
      amountCents: 9974,
      errors: [{ type: 'VALIDATION_ERROR', message: 'Declined' }],
      email: 'someone@example.com',
    }))
    expect(response.status).toBe(200)

    const [tag, json] = errorSpy.mock.calls[0]
    expect(tag).toBe('[Checkout Payment Error]')
    const logged = JSON.parse(json)
    expect(logged).toEqual(expect.objectContaining({
      stage: 'afterpay-tokenize',
      status: 'Error',
      amountCents: 9974,
      errors: [{ type: 'VALIDATION_ERROR', message: 'Declined' }],
    }))
    expect(json).not.toContain('someone@example.com')
  })

  it('rejects invalid JSON without logging', async () => {
    const response = await POST(makeRequest('not json'))
    expect(response.status).toBe(400)
    expect(errorSpy).not.toHaveBeenCalled()
  })
})
