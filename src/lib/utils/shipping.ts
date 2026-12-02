import { CANNOT_SHIP_CATEGORY_IDS, FREE_SHIPPING_PROMO, SHIPPING_FLAT_RATE_CENTS } from '@/lib/config/storeConfig';
import { clinicDayRange } from '@/lib/utils/clinicTime';

/** The free shipping promo if one is running at `now` (clinic time), otherwise null. */
export function activeFreeShippingPromo(now: Date = new Date()) {
    if (!FREE_SHIPPING_PROMO) return null;
    const { startAt, endAt } = clinicDayRange(FREE_SHIPPING_PROMO.startDate, FREE_SHIPPING_PROMO.endDate);
    const t = now.getTime();
    return t >= Date.parse(startAt) && t < Date.parse(endAt) ? FREE_SHIPPING_PROMO : null;
}

/** Shipping charged on a shipped order at `now`, in cents. */
export function shippingCents(now: Date = new Date()): number {
    return activeFreeShippingPromo(now) ? 0 : SHIPPING_FLAT_RATE_CENTS;
}

/** True if any of an item's Square category IDs marks it as unshippable. */
export function isCannotShip(categoryIds: (string | undefined | null)[]): boolean {
    return categoryIds.some((id) => !!id && CANNOT_SHIP_CATEGORY_IDS.includes(id));
}
