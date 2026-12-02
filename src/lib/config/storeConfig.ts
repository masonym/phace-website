/**
 * Store configuration.
 *
 * HIDDEN_CATEGORY_IDS: Square category IDs whose products should be hidden
 * from the storefront. Any product belonging to one of these categories is
 * filtered out server-side in ProductService.listProducts(), so it never
 * reaches the /api/products response or the /store page. These categories
 * are also hidden from the category list on the /book page.
 *
 * To find a category ID: open the category in Square, or inspect the
 * `categories[].id` values returned by /api/products.
 */
export const HIDDEN_CATEGORY_IDS: string[] = [
    // 'EXAMPLE_CATEGORY_ID',
    "I3UFN36WO3SYONZM2GUJVLRD", // Paz Retail
    "JOCFMCTA5Y7B2PRPIWMST26F", // Link Only (items sold via Square payment links, not the storefront)
];

/**
 * Store filter grouping.
 *
 * Preferred: in Square, put brand categories under a parent category named "Brands".
 * Those are listed under "Filter by Brand" and everything else under "Browse by Type".
 *
 * Until that exists, categories whose name contains one of these brand names are treated as brands.
 */
export const BRAND_PARENT_CATEGORY_NAMES = ['brands', 'brand', 'shop by brand'];

export const BRAND_NAME_FALLBACK: string[] = [
    "Aphina",
    "G.M. Collin",
    "Kala",
    "DMK",
    "Elle Hall",
    "Mifa",
    "Is Clinical",
    "Alumier",
    "Beautifi",
    "Bion",
    "Botanical Skincare",
    "Celluma",
    "Cheekbone",
    "Clarion",
    "ClearChoice",
    "ColorScience",
    "Colorescience",
    "DermaSpark",
    "DP4",
    "Freezpen",
    "Jessica",
    "Pura",
    "See You Sundae",
    "Sharplight",
    "Tizo",
    "Zena",
    "Phace",
    "Bushbalm",
];

/**
 * "Coming Soon" products.
 *
 * Any product in a Square category with one of these names (ignoring case and punctuation,
 * so "Coming Soon!" matches) is shown in the store with a "Join the Waitlist" form instead
 * of Add to Cart, even if it is also in a HIDDEN_CATEGORY_IDS category. Signups are
 * emailed to the clinic and listed under Admin > Product Waitlist.
 *
 * To launch a product, remove it from the category in Square. Changes show within a minute.
 */
export const COMING_SOON_CATEGORY_NAMES = ['coming soon'];

/**
 * Square categories for items that can't be shipped (e.g. prepaid service packages).
 * A cart holding any item in one of these categories is pickup only: checkout locks
 * Shipping off and the server refuses a shipped order. The owner tags items by adding
 * them to the category in Square; no code change is needed per item.
 */
export const CANNOT_SHIP_CATEGORY_IDS: string[] = [
    "EDKJ45ODMOWSX2PFTLLAC7EL", // Cannot Ship
];

/** Flat shipping rate charged on every shipped order, in cents (CAD). */
export const SHIPPING_FLAT_RATE_CENTS = 2500;

/**
 * Free shipping promo. Between startDate and endDate (inclusive, clinic calendar days,
 * yyyy-MM-dd) shipped orders aren't charged shipping and checkout shows the $25 crossed
 * out as FREE. Set to null when no promo is running.
 */
export const FREE_SHIPPING_PROMO: { label: string; startDate: string; endDate: string } | null = {
    label: 'Cyber Monday Free Shipping',
    startDate: '2026-12-01',
    endDate: '2026-12-01',
};
