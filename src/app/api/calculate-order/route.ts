import { NextRequest, NextResponse } from 'next/server';
import { ProductService } from '@/lib/services/productService';
import { cannotShipMessage, findUnshippableItems, resolveOrderDiscount } from '@/lib/services/orderDiscountService';
import { SquareClient, SquareEnvironment } from "square";
import { shippingCents } from '@/lib/utils/shipping';

const client = new SquareClient({
    token: process.env.SQUARE_ACCESS_TOKEN!,
    environment:
        process.env.SQUARE_ENVIRONMENT === "production"
            ? SquareEnvironment.Production
            : SquareEnvironment.Sandbox,
});

export async function POST(req: NextRequest) {
    const body = await req.json();
    const {
        currency,
        items,
        shippingAddress,
        locationId,
        fulfillmentMethod,
        discount,
    } = body;

    try {
        const effectiveLocationId = locationId || process.env.SQUARE_LOCATION_ID || process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
        if (!effectiveLocationId) {
            throw new Error('Square locationId is missing. Set NEXT_PUBLIC_SQUARE_LOCATION_ID.');
        }

        const effectiveCurrency = currency || 'CAD';

        const safeAddress = shippingAddress || {
            name: '',
            street: '',
            city: '',
            state: '',
            zipCode: '',
        };

        if (!Array.isArray(items) || items.length === 0) {
            return NextResponse.json({ error: 'No items provided for order calculation.' }, { status: 400 });
        }
        const missingIds: number[] = [];
        const missingPrices: number[] = [];
        items.forEach((it: any, idx: number) => {
            const id = it?.catalogObjectId || it?.variationId;
            if (!id) missingIds.push(idx);
            
            const price = it?.basePrice || it?.price;
            if (!price || price <= 0) missingPrices.push(idx);
        });
        if (missingIds.length > 0) {
            return NextResponse.json({
                error: `One or more items are missing variationId/catalogObjectId at indices: ${missingIds.join(', ')}`,
            }, { status: 400 });
        }
        if (missingPrices.length > 0) {
            return NextResponse.json({
                error: `One or more items are missing valid price data (basePrice/price) at indices: ${missingPrices.join(', ')}`,
            }, { status: 400 });
        }

        if (fulfillmentMethod === 'shipping') {
            const unshippable = await findUnshippableItems(items);
            if (unshippable.length > 0) {
                return NextResponse.json({ error: cannotShipMessage(unshippable) }, { status: 400 });
            }
        }

        const order: any = {
            locationId: effectiveLocationId,
            pricingOptions: {
                autoApplyDiscounts: true,
                autoApplyTaxes: true,
            },
            lineItems: items.map((item: any) => ({
                // Use Square catalog variation ID so pricing rules/discounts auto-apply.
                // No basePriceMoney: Square would price the line at the cart's saved price, which goes
                // stale when a price changes, while /api/square-payment charges the catalog price.
                // Afterpay rejects the payment when the amount shown and the amount charged differ.
                catalogObjectId: item.catalogObjectId || item.variationId,
                quantity: item.quantity.toString(),
            })),
        };

        // Only the coupon code is taken from the browser; the amount is worked out here
        const resolvedDiscount = await resolveOrderDiscount(items, discount?.code);
        if (resolvedDiscount) {
            order.discounts = [
                {
                    name: `${resolvedDiscount.name} (${resolvedDiscount.code})`,
                    type: 'FIXED_AMOUNT',
                    amountMoney: {
                        amount: BigInt(Math.round(resolvedDiscount.discountAmount * 100)), // discount amount in cents
                        currency: effectiveCurrency,
                    },
                    scope: 'ORDER',
                }
            ];
        }

        const shippingAmount = shippingCents();
        if (fulfillmentMethod === 'shipping' && shippingAmount > 0) {
            // Apply a flat shipping service charge for preview without adding a fulfillment to avoid extra required fields
            order.serviceCharges = [
                {
                    name: 'Shipping',
                    amountMoney: {
                        amount: BigInt(shippingAmount),
                        currency: 'CAD',
                    },
                    calculationPhase: 'TOTAL_PHASE',
                },
            ];
        }

        const response = await client.orders.calculate({ order });

        return NextResponse.json(JSON.parse(ProductService.safeStringify({ order: response.order })));
    } catch (error: any) {
        const detail = error?.body?.errors?.[0]?.detail || error?.message || 'An unexpected error occurred';
        console.error('[Square Calculate Order Error]', { detail, raw: error?.body || error });
        return NextResponse.json({ error: detail }, { status: 500 });
    }
}
