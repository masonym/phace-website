/**
 * Configuration for booking addons
 */

// Categories that should skip the addon step entirely
export const CATEGORIES_WITHOUT_ADDONS: [string, ...string[]] = [
  // Add category IDs here
  // Example: "ABCDEF123456"
  "GC6LPGDPADKMBEGLYV4VPHOJ",
  "ZN4TKPGLOTMQJ3T4L6PRSS7W",
  "4UITW7NR3E24ZZVYSL3JK5SP",
  "TWU6Q3WLCMXFEGREMSIFGL4L",
  "RDGMGYGS3NE6GSISO4TK62BS",
  "X3BO35QB44Z4FD6HZMAHHM2I",
  "VGDIAL5ORDZFJGH35U6HDDVD", // NAILS
  "E5R7RBDJFOEXNCW2DUDXBCQD", // Consultations
  "5U7VVIIOA6NL7XBM57CJ5XPF", // Cosmetic Injectables
  "RP2H7IHERJJP3FTMSFCMYVT3", // Laser Hair Removal
  "FRLJLSY4NHL4GXBPRCME6Y6Y", // Naturopath
];

// Service-specific addon mappings
// If a service is not in this map, it will show all available addons
// If a service has an empty array, it will show no addons
export const SERVICE_ADDON_MAP: Record<string, string[]> = {
  // Map service IDs to arrays of addon IDs
  // Example: "SERVICE_ID": ["ADDON_ID1", "ADDON_ID2"]
};

// Category-level addon mappings (applies to all services in that category)
// This is a fallback if a specific service mapping isn't defined
export const CATEGORY_ADDON_MAP: Record<string, string[]> = {
  // Map category IDs to arrays of addon IDs
  // Example: "CATEGORY_ID": ["ADDON_ID1", "ADDON_ID2"]
};

/**
 * Which add-ons are offered with a service, applying the rules above in order:
 * excluded category -> none, service mapping, category mapping, otherwise all.
 * Shared by the booking flow and the admin pages so they always agree.
 */
export function getAllowedAddonIds(
  service: { id: string; categoryIds?: string[] },
  allAddonIds: string[]
): string[] {
  const categoryIds = service.categoryIds ?? [];

  if (categoryIds.some(id => CATEGORIES_WITHOUT_ADDONS.includes(id))) return [];

  const serviceMapping = SERVICE_ADDON_MAP[service.id];
  if (serviceMapping) return allAddonIds.filter(id => serviceMapping.includes(id));

  const categoryWithMapping = categoryIds.find(id => CATEGORY_ADDON_MAP[id]);
  const categoryMapping = categoryWithMapping ? CATEGORY_ADDON_MAP[categoryWithMapping] : undefined;
  if (categoryMapping) {
    return allAddonIds.filter(id => categoryMapping.includes(id));
  }

  return allAddonIds;
}

// CATEGORIES FOR MY SAKE:
