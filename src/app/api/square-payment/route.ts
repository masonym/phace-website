
import { NextRequest, NextResponse } from 'next/server';
import { ProductService } from '@/lib/services/productService';
import { cannotShipMessage, findUnshippableItems, resolveOrderDiscount } from '@/lib/services/orderDiscountService';
import { SimpleCouponService } from '@/lib/services/simpleCouponService';
import { EmailService, OrderConfirmationData } from '@/lib/services/emailService';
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

        const order: any = {
                locationId,
                pricingOptions: {
                    autoApplyDiscounts: true,
                    autoApplyTaxes: true,
                },
                lineItems: items.map((item: any) => ({
                    // Use Square catalog variation ID so pricing rules/discounts auto-apply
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
                        currency,
                    },
                    scope: 'ORDER',
                }
            ];
        }

        if (fulfillmentMethod === 'shipping') {
            const shippingCharge = shippingCents();
            if (shippingCharge > 0) {
                order.serviceCharges = [
                    {
                        name: 'Shipping',
                        amountMoney: {
                            amount: BigInt(shippingCharge),
                            currency: 'CAD',
                        },
                        calculationPhase: 'TOTAL_PHASE',
                    },
                ];
            }
            order.fulfillments = [
                {
                    type: 'SHIPMENT' as any,
                    state: 'PROPOSED' as any,
                    shipmentDetails: {
                        recipient: {
                            displayName: shippingAddress.name,
                            address: {
                                addressLine1: shippingAddress.street,
                                locality: shippingAddress.city,
                                administrativeDistrictLevel1: shippingAddress.state,
                                postalCode: shippingAddress.zipCode,
                                country: 'CA' as any,
                            },
                        },
                    },
                },
            ];
        } else { // pickup
            order.fulfillments = [
                {
                    type: 'PICKUP' as any,
                    state: 'PROPOSED' as any,
                    pickupDetails: {
                        recipient: {
                            displayName: shippingAddress.name,
                        },
                        isCurbsidePickup: false,
                        note: 'Order ready for pickup.',
                        scheduleType: 'ASAP',
                    }
                },
            ];
        }

        const orderResponse = await client.orders.create({ order });

        const orderId = orderResponse.order?.id;
        const totalAmount = orderResponse.order?.totalMoney?.amount;

        if (!orderId || totalAmount === undefined) {
            throw new Error('Failed to create order with Square or retrieve total amount');
        }
        orderTotalCents = Number(totalAmount);

        // Pickup orders paid by card may come without an address
        const address = shippingAddress.street?.trim()
            ? {
                addressLine1: shippingAddress.street,
                locality: shippingAddress.city,
                administrativeDistrictLevel1: shippingAddress.state,
                postalCode: shippingAddress.zipCode,
                country: 'CA' as any,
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
            locationId,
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
        const squareOrder = orderResponse.order!;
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
            shippingFormatted: shippingAmount && shippingAmount > BigInt(0)
                ? formatMoney(shippingAmount)
                : fulfillmentMethod === 'shipping' ? 'Free' : undefined,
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
    } catch (error: any) {
        const message =
            error?.body?.errors?.[0]?.detail ||
            error?.message ||
            'An unexpected error occurred';
        // Structured so declines (e.g. Afterpay GENERIC_DECLINE) can be found in the server logs.
        // No customer details are logged, only what's needed to look the payment up in Square.
        const failedPayment = error?.body?.payment;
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
            errors: (error?.body?.errors ?? error?.errors ?? []).map((e: any) => ({
                code: e?.code,
                category: e?.category,
                detail: e?.detail,
            })),
            message,
        }));
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
