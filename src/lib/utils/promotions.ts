import type { CartItem } from '@/types/product';

/**
 * Calculates the "Buy 2 Get 1 Free" discount for qualifying cart items.
 *
 * Rules:
 * - Only items belonging to the promo category qualify.
 * - Qualifying unit prices are sorted descending (most expensive first).
 * - For every 3 qualifying units, the cheapest of the trio (index 2, 5, 8 ...) is free.
 * - Returns 0 if fewer than 3 qualifying units are in the cart.
 *
 * @param cart         Current cart items
 * @param categoryId   Square catalog category ID that triggers the promotion
 * @returns            Total discount amount in dollars
 */
export function calculateB2G1Discount(cart: CartItem[], categoryId: string): number {
    if (!categoryId) return 0;

    const qualifyingPrices: number[] = [];

    for (const item of cart) {
        if (item.categoryIds.includes(categoryId)) {
            for (let i = 0; i < item.quantity; i++) qualifyingPrices.push(item.price);
        }
    }

    return calculateB2G1DiscountFromPrices(qualifyingPrices);
}

/**
 * Core B2G1 rule over a flat list of qualifying unit prices (one entry per unit).
 * Shared by the client cart preview and the server-side payment calculation.
 */
export function calculateB2G1DiscountFromPrices(unitPrices: number[]): number {
    const qualifyingPrices = [...unitPrices];
    if (qualifyingPrices.length < 3) return 0;

    // sort descending: most expensive first
    qualifyingPrices.sort((a, b) => b - a);

    // every 3rd unit starting at index 2 is free (the cheapest of each trio)
    const discount = qualifyingPrices
        .filter((_, index) => (index + 1) % 3 === 0)
        .reduce((sum, price) => sum + price, 0);

    return Math.round(discount * 100) / 100;
}

/**
 * Returns how many free items are included in a B2G1 discount given a set of qualifying units.
 * Useful for UI messaging (e.g. "1 item free").
 */
export function countB2G1FreeItems(cart: CartItem[], categoryId: string): number {
    if (!categoryId) return 0;

    let qualifyingCount = 0;

    for (const item of cart) {
        if (item.categoryIds.includes(categoryId)) qualifyingCount += item.quantity;
    }

    return Math.floor(qualifyingCount / 3);
}
