import { squareClient } from '@/lib/services/squareClient';
import type { Square } from 'square';

import type { SimpleCoupon } from '@/lib/services/simpleCouponService';
import { SimpleCouponService } from '@/lib/services/simpleCouponService';
import { calculateB2G1DiscountFromPrices } from '@/lib/utils/promotions';
import { isCannotShip, shippingCents } from '@/lib/utils/shipping';

const client = squareClient;


export interface OrderItemInput {
    variationId?: string;
    catalogObjectId?: string;
    quantity: number;
}

export interface ResolvedDiscount {
    name: string;
    code: string;
    couponCode: string | null;
    /** Total discount in dollars */
    discountAmount: number;
}

/** Square category whose items get Buy 2 Get 1 Free at checkout; empty when the promotion is off */
export function getB2G1CategoryId(): string {
    return process.env.B2G1_PROMO_CATEGORY_ID || process.env.NEXT_PUBLIC_B2G1_PROMO_CATEGORY_ID || '';
}

export interface CouponPreview {
    coupon: SimpleCoupon;
    /** Coupon discount in dollars */
    discountAmount: number;
    /** Subtotal of the items the coupon applies to */
    eligibleSubtotal: number;
}

interface PricedLine {
    unitPrice: number;
    quantity: number;
    categoryIds: string[];
    itemName: string;
}

/**
 * Prices the cart from the Square catalog and attaches each line's category IDs.
 */
async function loadPricedLines(items: OrderItemInput[]): Promise<PricedLine[]> {
    const variationIds = Array.from(new Set(
        items.map((item) => item.catalogObjectId || item.variationId).filter(Boolean) as string[]
    ));
    if (variationIds.length === 0) return [];

    const result = await client.catalog.batchGet({
        objectIds: variationIds,
        includeRelatedObjects: true,
    });

    const unitPriceByVariation = new Map<string, number>();
    const itemIdByVariation = new Map<string, string>();
    for (const obj of result.objects ?? []) {
        if (obj.type !== 'ITEM_VARIATION') continue;
        const data = obj.itemVariationData;
        // Variable-priced items have no catalog price; they get no discount credit
        const cents = Number(data?.priceMoney?.amount ?? 0);
        unitPriceByVariation.set(obj.id, cents / 100);
        if (data?.itemId) itemIdByVariation.set(obj.id, data.itemId);
    }

    const categoryIdsByItem = new Map<string, string[]>();
    const nameByItem = new Map<string, string>();
    for (const obj of [...(result.relatedObjects ?? []), ...(result.objects ?? [])]) {
        if (obj.type !== 'ITEM') continue;
        const itemData = obj.itemData as any;
        const ids: string[] = (itemData?.categories ?? []).map((c: { id?: string }) => c.id).filter(Boolean);
        if (itemData?.categoryId) ids.push(itemData.categoryId);
        categoryIdsByItem.set(obj.id, ids);
        nameByItem.set(obj.id, itemData?.name ?? '');
    }

    const lines: PricedLine[] = [];
    for (const item of items) {
        const id = item.catalogObjectId || item.variationId;
        if (!id) continue;
        const itemId = itemIdByVariation.get(id);
        lines.push({
            unitPrice: unitPriceByVariation.get(id) ?? 0,
            quantity: Math.max(0, Math.floor(Number(item.quantity) || 0)),
            categoryIds: itemId ? categoryIdsByItem.get(itemId) ?? [] : [],
            itemName: itemId ? nameByItem.get(itemId) ?? '' : '',
        });
    }
    return lines;
}

/**
 * Subtotal of the lines a coupon covers. A coupon with no categories covers the whole order.
 */
function couponEligibleSubtotal(lines: PricedLine[], coupon: SimpleCoupon): number {
    const scope = coupon.categoryIds ?? [];
    return lines
        .filter((line) => scope.length === 0 || line.categoryIds.some((id) => scope.includes(id)))
        .reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

/**
 * Works out the order discount on the server from Square catalog prices.
 * Never trust a discount amount sent by the browser -- only the coupon code.
 */
export async function resolveOrderDiscount(
    items: OrderItemInput[],
    requestedCouponCode?: string | null
): Promise<ResolvedDiscount | null> {
    const b2g1CategoryId = getB2G1CategoryId();
    const hasCoupon = !!requestedCouponCode && requestedCouponCode.toUpperCase() !== 'B2G1';
    if (!hasCoupon && !b2g1CategoryId) return null;

    const lines = await loadPricedLines(items);
    if (lines.length === 0) return null;

    let subtotal = 0;
    const qualifyingPrices: number[] = [];
    for (const line of lines) {
        subtotal += line.unitPrice * line.quantity;
        if (b2g1CategoryId && line.categoryIds.includes(b2g1CategoryId)) {
            for (let i = 0; i < line.quantity; i++) qualifyingPrices.push(line.unitPrice);
        }
    }

    const b2g1Amount = calculateB2G1DiscountFromPrices(qualifyingPrices);

    let couponAmount = 0;
    let couponName: string | null = null;
    let couponCode: string | null = null;
    if (hasCoupon) {
        const coupon = await SimpleCouponService.validateCoupon(requestedCouponCode!);
        if (coupon) {
            // Matches the checkout preview: coupons apply to the product subtotal, not shipping
            couponAmount = SimpleCouponService.calculateDiscount(coupon, couponEligibleSubtotal(lines, coupon));
            if (couponAmount > 0) {
                couponName = coupon.name;
                couponCode = coupon.code;
            }
        }
    }

    const discountAmount = Math.min(
        subtotal,
        Math.round((b2g1Amount + couponAmount) * 100) / 100
    );
    if (discountAmount <= 0) return null;

    const nameParts: string[] = [];
    if (b2g1Amount > 0) nameParts.push('Buy 2 Get 1 Free');
    if (couponName) nameParts.push(couponName);

    return {
        name: nameParts.join(' + '),
        code: couponCode ?? 'B2G1',
        couponCode,
        discountAmount,
    };
}

/**
 * Coupon-only discount for the checkout preview (B2G1 is shown separately there).
 * Returns null if the code is invalid; discountAmount is 0 if nothing in the cart qualifies.
 */
export async function previewCouponDiscount(
    items: OrderItemInput[],
    couponCode: string
): Promise<CouponPreview | null> {
    const coupon = await SimpleCouponService.validateCoupon(couponCode);
    if (!coupon) return null;

    const lines = await loadPricedLines(items);
    const eligibleSubtotal = couponEligibleSubtotal(lines, coupon);
    const discountAmount = Math.round(SimpleCouponService.calculateDiscount(coupon, eligibleSubtotal) * 100) / 100;
    return { coupon, discountAmount, eligibleSubtotal };
}

/**
 * Names of the cart items that can't be shipped (in a CANNOT_SHIP_CATEGORY_IDS category),
 * looked up in the Square catalog so a stale or tampered cart can't get around it.
 */
export async function findUnshippableItems(items: OrderItemInput[]): Promise<string[]> {
    const lines = await loadPricedLines(items);
    const names = lines
        .filter((line) => isCannotShip(line.categoryIds))
        .map((line) => line.itemName || 'An item in your cart');
    return Array.from(new Set(names));
}


export interface StoreShippingAddress {
    name: string;
    street: string;
    city: string;
    state: string;
    zipCode: string;
}

export interface BuildStoreOrderParams {
    items: OrderItemInput[];
    currency: Square.Currency;
    locationId: string;
    fulfillmentMethod: 'shipping' | 'pickup';
    discountCode?: string | null;
    shippingAddress?: StoreShippingAddress;
    /** Payment orders need Square fulfillment records; calculation previews do not. */
    includeFulfillment?: boolean;
}

function shipmentFulfillment(shippingAddress: StoreShippingAddress): Square.Fulfillment {
    return {
        type: 'SHIPMENT',
        state: 'PROPOSED',
        shipmentDetails: {
            recipient: {
                displayName: shippingAddress.name,
                address: {
                    addressLine1: shippingAddress.street,
                    locality: shippingAddress.city,
                    administrativeDistrictLevel1: shippingAddress.state,
                    postalCode: shippingAddress.zipCode,
                    country: 'CA',
                },
            },
        },
    };
}

function pickupFulfillment(shippingAddress: StoreShippingAddress): Square.Fulfillment {
    return {
        type: 'PICKUP',
        state: 'PROPOSED',
        pickupDetails: {
            recipient: { displayName: shippingAddress.name },
            isCurbsidePickup: false,
            note: 'Order ready for pickup.',
            scheduleType: 'ASAP',
        },
    };
}

/**
 * Builds the same catalog-priced Square order used by both checkout total preview and payment.
 * Keeping this in one place prevents the preview and the charge from drifting apart.
 */
export async function buildStoreOrder({
    items,
    currency,
    locationId,
    fulfillmentMethod,
    discountCode,
    shippingAddress,
    includeFulfillment = false,
}: BuildStoreOrderParams): Promise<{ order: Square.Order; resolvedDiscount: ResolvedDiscount | null }> {
    const order: Square.Order = {
        locationId,
        pricingOptions: {
            autoApplyDiscounts: true,
            autoApplyTaxes: true,
        },
        lineItems: items.map(item => ({
            // Use Square catalog variation IDs so pricing rules/discounts auto-apply.
            catalogObjectId: item.catalogObjectId ?? item.variationId,
            quantity: item.quantity.toString(),
        })),
    };

    // Only the coupon code is taken from the browser; the amount is worked out here
    const resolvedDiscount = await resolveOrderDiscount(items, discountCode);
    if (resolvedDiscount) {
        order.discounts = [{
            name: `${resolvedDiscount.name} (${resolvedDiscount.code})`,
            type: 'FIXED_AMOUNT',
            amountMoney: {
                amount: BigInt(Math.round(resolvedDiscount.discountAmount * 100)),
                currency,
            },
            scope: 'ORDER',
        }];
    }

    const shippingCharge = fulfillmentMethod === 'shipping' ? shippingCents() : 0;
    if (shippingCharge > 0) {
        order.serviceCharges = [{
            name: 'Shipping',
            amountMoney: {
                amount: BigInt(shippingCharge),
                currency,
            },
            calculationPhase: 'TOTAL_PHASE',
        }];
    }

    if (includeFulfillment && shippingAddress) {
        order.fulfillments = [fulfillmentMethod === 'shipping'
            ? shipmentFulfillment(shippingAddress)
            : pickupFulfillment(shippingAddress)];
    }

    return { order, resolvedDiscount };
}

/** Customer-facing message for a shipped order holding items that can't be shipped. */
export function cannotShipMessage(names: string[]): string {
    const list = names.join(', ');
    return `${list} can't be shipped. Please choose Local Pickup for this order.`;
}
