import { CANNOT_SHIP_CATEGORY_IDS, HIDDEN_CATEGORY_IDS } from '@/lib/config/storeConfig';

/** staffId value meaning "any provider who offers this service" */
export const ANY_STAFF_ID = 'any';

/** Square categories that exist for retail/promos and shouldn't be offered as bookable services */
const EXCLUDED_BOOKING_CATEGORY_NAMES = [
    'add-ons',
    'gift cards',
    'retail',
    'black friday service packages',
    'buy 2 get 1 free',
    'paz retail',
];

/** Square category IDs hidden from booking only (unlike HIDDEN_CATEGORY_IDS, these stay in the store) */
const EXCLUDED_BOOKING_CATEGORY_IDS = [
    'MFYGXN6MIRAE3DTK64I2Y7MR', // Coming Soon (store waitlist products)
    '4SBOQJ4HF6RJVN4N4SYXMD2X', // BLACK FRIDAY PACKAGES (prepaid retail packages, not bookable)
];

export function isBookableCategory(category: { id: string; name?: string; isActive?: boolean }): boolean {
    if (category.isActive === false) return false;
    if (HIDDEN_CATEGORY_IDS.includes(category.id)) return false;
    if (EXCLUDED_BOOKING_CATEGORY_IDS.includes(category.id)) return false;
    if (CANNOT_SHIP_CATEGORY_IDS.includes(category.id)) return false;
    return !EXCLUDED_BOOKING_CATEGORY_NAMES.includes((category.name ?? '').toLowerCase().trim());
}
