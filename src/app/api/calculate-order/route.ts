import type { NextRequest} from 'next/server';
import { NextResponse } from 'next/server';
import { ProductService } from '@/lib/services/productService';
import { buildStoreOrder, cannotShipMessage, findUnshippableItems } from '@/lib/services/orderDiscountService';
import type { OrderItemInput } from '@/lib/services/orderDiscountService';
import type { Square } from 'square';
import { squareClient } from '@/lib/services/squareClient';

const client = squareClient;

interface CalculateOrderRequest {
    currency?: Square.Currency;
    items?: OrderItemInput[];
    locationId?: string;
    fulfillmentMethod?: 'shipping' | 'pickup';
    discount?: { code?: string };
}

export async function POST(req: NextRequest) {
    const body = await req.json() as CalculateOrderRequest;
    const {
        currency,
        items,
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

        if (!Array.isArray(items) || items.length === 0) {
            return NextResponse.json({ error: 'No items provided for order calculation.' }, { status: 400 });
        }
        const missingIds = items.flatMap((item, index) =>
            item.catalogObjectId ?? item.variationId ? [] : [index]
        );
        if (missingIds.length > 0) {
            return NextResponse.json({
                error: `One or more items are missing variationId/catalogObjectId at indices: ${missingIds.join(', ')}`,
            }, { status: 400 });
        }

        if (fulfillmentMethod === 'shipping') {
            const unshippable = await findUnshippableItems(items);
            if (unshippable.length > 0) {
                return NextResponse.json({ error: cannotShipMessage(unshippable) }, { status: 400 });
            }
        }

        const { order } = await buildStoreOrder({
            items,
            currency: effectiveCurrency,
            locationId: effectiveLocationId,
            fulfillmentMethod: fulfillmentMethod ?? 'pickup',
            discountCode: discount?.code,
        });

        const response = await client.orders.calculate({ order });

        return NextResponse.json(JSON.parse(ProductService.safeStringify({ order: response.order })));
    } catch (error: any) {
        const detail = error?.body?.errors?.[0]?.detail || error?.message || 'An unexpected error occurred';
        console.error('[Square Calculate Order Error]', { detail, raw: error?.body || error });
        return NextResponse.json({ error: detail }, { status: 500 });
    }
}
