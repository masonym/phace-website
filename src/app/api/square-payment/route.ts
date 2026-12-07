
import type { NextRequest} from 'next/server';
import { NextResponse } from 'next/server';
import { ProductService } from '@/lib/services/productService';
import { buildStoreOrder, cannotShipMessage, findUnshippableItems } from '@/lib/services/orderDiscountService';
import type { OrderItemInput } from '@/lib/services/orderDiscountService';
import { SimpleCouponService } from '@/lib/services/simpleCouponService';
import type { OrderConfirmationData } from '@/lib/services/emailService';
import { EmailService } from '@/lib/services/emailService';
import { squareClient } from '@/lib/services/squareClient';
import type { Square } from 'square';

const client = squareClient;

type CheckoutItemInput = OrderItemInput;

interface CheckoutAddressInput {
    name: string;
    email: string;
    phone: string;
    street: string;
    city: string;
    state: string;
    zipCode: string;
}

interface SquarePaymentRequest {
    sourceId: string;
    currency: Square.Currency;
    items: CheckoutItemInput[];
    shippingAddress: CheckoutAddressInput;
    locationId?: string;
    fulfillmentMethod: 'shipping' | 'pickup';
    discount?: { code?: string };
    paymentMethod?: string;
    amount?: number;
    afterpayAmountCents?: number;
}

interface SquareErrorDetails {
    code?: string;
    category?: string;
    detail?: string;
}

interface SquareFailure {
    body?: {
        errors?: SquareErrorDetails[];
        payment?: { id?: string; status?: string };
    };
    errors?: SquareErrorDetails[];
    message?: string;
}

const errorDetails = (error: unknown): SquareFailure =>
    typeof error === 'object' && error !== null ? error as SquareFailure : {};

export async function POST(req: NextRequest) {
    const body = await req.json() as SquarePaymentRequest;
    const {
        sourceId,
        currency,
        items,
        shippingAddress,
        locationId,
        fulfillmentMethod,
        discount,
        paymentMethod,
        amount: approvedAmountCents,
        afterpayAmountCents,
    } = body;

    // Tracked so a failure log says which Square call failed
    let stage: 'order' | 'customer' | 'payment' | 'after-payment' = 'order';
    let orderTotalCents: number | undefined;

    try {
        // Checked before anything is created or charged
        if (fulfillmentMethod === 'shipping') {
            const unshippable = await findUnshippableItems(items);
            if (unshippable.length > 0) {
                console.warn('[square-payment] shipping refused for unshippable items', { unshippable });
                return NextResponse.json({ error: cannotShipMessage(unshippable) }, { status: 400 });
            }
        }

        const effectiveLocationId = locationId ?? process.env.SQUARE_LOCATION_ID ?? process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
        if (!effectiveLocationId) throw new Error('Square locationId is missing.');

        const { order, resolvedDiscount } = await buildStoreOrder({
            items,
            currency,
            locationId: effectiveLocationId,
            fulfillmentMethod,
            discountCode: discount?.code,
            shippingAddress,
            includeFulfillment: true,
        });

        const orderResponse = await client.orders.create({ order });
        const squareOrder = orderResponse.order;
        const orderId = squareOrder?.id;
        const totalAmount = squareOrder?.totalMoney?.amount;

        if (!squareOrder || !orderId || totalAmount === undefined) {
            throw new Error('Failed to create order with Square or retrieve total amount');
        }
        orderTotalCents = Number(totalAmount);

        // Pickup orders paid by card may come without an address
        const address: Square.Address | undefined = shippingAddress.street?.trim()
            ? {
                addressLine1: shippingAddress.street,
                locality: shippingAddress.city,
                administrativeDistrictLevel1: shippingAddress.state,
                postalCode: shippingAddress.zipCode,
                country: 'CA',
            }
            : undefined;

        // Create or retrieve Square customer for receipt email and customer history
        const nameParts = shippingAddress.name.split(' ').filter(Boolean);
        const givenName = nameParts[0] || '';
        const familyName = nameParts.slice(1).join(' ') || '';

        stage = 'customer';
        const customerResponse = await client.customers.create({
            idempotencyKey: crypto.randomUUID(),
            emailAddress: shippingAddress.email,
            givenName,
            familyName,
            phoneNumber: shippingAddress.phone ? `+1${shippingAddress.phone.replace(/\D/g, '')}` : undefined,
            address,
        });

        const customerId = customerResponse.customer?.id;
        if (!customerId) {
            throw new Error('Failed to create Square customer');
        }

        stage = 'payment';
        const paymentResponse = await client.payments.create({
            idempotencyKey: crypto.randomUUID(),
            sourceId,
            amountMoney: {
                amount: totalAmount,
                currency,
            },
            locationId: effectiveLocationId,
            orderId,
            customerId,
            shippingAddress: fulfillmentMethod === 'shipping' ? address : undefined,
            note: `Purchase of ${items.length} item(s)`,
            autocomplete: true,
        });

        stage = 'after-payment';

        if (resolvedDiscount?.couponCode) {
            // Count the use so coupon usage limits are enforced
            await SimpleCouponService.applyCoupon(resolvedDiscount.couponCode);
        }

        // Send the customer's branded confirmation and the shop's new order alert via AWS SES
        const formatMoney = (amount: bigint | null | undefined) =>
            `$${((Number(amount ?? BigInt(0))) / 100).toFixed(2)} CAD`;

        // Item prices and subtotal are before discount and tax (grossSalesMoney), so that
        // subtotal - discount + shipping + tax adds up to the order total
        const lineItems = squareOrder.lineItems ?? [];
        const itemGross = (li: (typeof lineItems)[number]) =>
            li.grossSalesMoney?.amount ?? li.totalMoney?.amount ?? BigInt(0);
        const subtotalCents = lineItems.reduce((sum, li) => sum + itemGross(li), BigInt(0));

        const discountAmount = squareOrder.totalDiscountMoney?.amount;
        const shippingAmount = squareOrder.totalServiceChargeMoney?.amount;
        let shippingFormatted: string | undefined;
        if (shippingAmount && shippingAmount > BigInt(0)) shippingFormatted = formatMoney(shippingAmount);
        else if (fulfillmentMethod === 'shipping') shippingFormatted = 'Free';

        const emailData: OrderConfirmationData = {
            orderId: orderId,
            customerName: shippingAddress.name,
            customerEmail: shippingAddress.email,
            items: lineItems.map((li) => ({
                name: li.name ?? 'Item',
                variationName: li.variationName ?? undefined,
                quantity: li.quantity ?? '1',
                totalFormatted: formatMoney(itemGross(li)),
            })),
            subtotalFormatted: formatMoney(subtotalCents),
            taxFormatted: formatMoney(squareOrder.totalTaxMoney?.amount),
            discountFormatted: discountAmount && discountAmount > BigInt(0)
                ? formatMoney(discountAmount)
                : undefined,
            shippingFormatted,
            totalFormatted: formatMoney(squareOrder.totalMoney?.amount),
            fulfillmentMethod: fulfillmentMethod === 'shipping' ? 'shipping' : 'pickup',
            shippingAddress: fulfillmentMethod === 'shipping' ? {
                street: shippingAddress.street,
                city: shippingAddress.city,
                state: shippingAddress.state,
                zipCode: shippingAddress.zipCode,
            } : undefined,
            receiptUrl: paymentResponse.payment?.receiptUrl ?? undefined,
        };

        // Either email failing is logged but never fails the paid order
        const [confirmation, alert] = await Promise.allSettled([
            EmailService.sendOrderConfirmation(emailData),
            EmailService.sendNewOrderAlert({ ...emailData, customerPhone: shippingAddress.phone || undefined }),
        ]);
        if (confirmation.status === 'rejected') {
            console.error('[Email Error] Failed to send order confirmation:', confirmation.reason);
        }
        if (alert.status === 'rejected') {
            console.error('[Email Error] Failed to send new order alert:', alert.reason);
        }

        return NextResponse.json(JSON.parse(ProductService.safeStringify({ payment: paymentResponse.payment })));
    } catch (error) {
        const failure = errorDetails(error);
        const message =
            failure.body?.errors?.[0]?.detail ??
            failure.message ??
            'An unexpected error occurred';
        // Structured so declines (e.g. Afterpay GENERIC_DECLINE) can be found in the server logs.
        // No customer details are logged, only what's needed to look the payment up in Square.
        const failedPayment = failure.body?.payment;
        console.error('[Square Payment Error]', JSON.stringify({
            stage,
            paymentMethod: paymentMethod ?? 'unknown',
            fulfillmentMethod,
            // A mismatch here matters for Afterpay, which only approves the amount the shopper saw
            approvedAmountCents: typeof approvedAmountCents === 'number' ? approvedAmountCents : null,
            // The amount the Afterpay popup was opened with; Square rejects the payment if it differs
            afterpayAmountCents: typeof afterpayAmountCents === 'number' ? afterpayAmountCents : null,
            orderTotalCents: orderTotalCents ?? null,
            paymentId: failedPayment?.id ?? null,
            paymentStatus: failedPayment?.status ?? null,
            errors: (failure.body?.errors ?? failure.errors ?? []).map(e => ({
                code: e.code,
                category: e.category,
                detail: e.detail,
            })),
            message,
        }));
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
