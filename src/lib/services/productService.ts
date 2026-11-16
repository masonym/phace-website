import { Square } from "square";
import { SquareClient, SquareEnvironment } from "square";
import { COMING_SOON_CATEGORY_NAMES, HIDDEN_CATEGORY_IDS } from "@/lib/config/storeConfig";

const client = new SquareClient({
    token: process.env.SQUARE_ACCESS_TOKEN!,
    environment:
        process.env.SQUARE_ENVIRONMENT === "production"
            ? SquareEnvironment.Production
            : SquareEnvironment.Sandbox,
});

const COMING_SOON_CACHE_MS = 60 * 1000;
let comingSoonCache: { ids: Set<string>; fetchedAt: number } | null = null;

// "Coming Soon!" and "coming  soon" both become "coming soon"
const normalizeCategoryName = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export class ProductService {

    /**
     * Helper function to safely convert BigInt values to numbers
     * @param value The value to convert
     */
    static safeNumber(value: number | bigint): number {
        if (typeof value === 'bigint') {
            return Number(value);
        }
        return value;
    }

    /**
     * Helper function to safely stringify objects with BigInt values
     * @param obj The object to stringify
     */
    static safeStringify(obj: any): string {
        return JSON.stringify(obj, (_, value) => {
            if (typeof value === 'bigint') {
                return value.toString();
            }
            return value;
        }, 2);
    }

    /**
     * Fetch a list of products from Square
     */
    /**
     * Get image URL from related objects
     * @param imageId The image ID from catalog item
     * @param relatedObjects Array of related objects from Square API response
     * @returns URL of the image or undefined if not found
     */
    static getImageUrlFromRelatedObjects(imageId: string, relatedObjects?: Square.CatalogObject[]): string | undefined {
        if (!relatedObjects || !imageId) return undefined;
        
        const imageObject = relatedObjects.find(
            obj => obj.type === 'IMAGE' && obj.id === imageId
        );
        
        // Type assertion for imageData which exists on IMAGE type objects
        if (imageObject && 'imageData' in imageObject) {
            return (imageObject as any).imageData?.url;
        }
        
        return undefined;
    }
    
    /**
     * Get all image URLs for a catalog item from related objects
     * @param item The catalog item
     * @param relatedObjects Array of related objects from Square API response
     * @returns Array of image URLs
     */
    static getImageUrlsForItem(item: Square.CatalogObject, relatedObjects?: Square.CatalogObject[]): string[] {
        // Check if item is of type ITEM and has imageIds
        if (item.type !== 'ITEM' || !item.itemData || !('imageIds' in item.itemData) || !relatedObjects) return [];
        
        // Type assertion to access imageIds
        const imageIds = (item.itemData as any).imageIds || [];
        
        const imageUrls = imageIds
            .map((imageId: string) => this.getImageUrlFromRelatedObjects(imageId, relatedObjects))
            .filter((url: string | undefined) => url !== undefined) as string[];
            
        return imageUrls;
    }

    /**
     * IDs of the Square categories that mark a product as "Coming Soon" (matched by name)
     */
    static async getComingSoonCategoryIds(): Promise<Set<string>> {
        if (comingSoonCache && Date.now() - comingSoonCache.fetchedAt < COMING_SOON_CACHE_MS) {
            return comingSoonCache.ids;
        }

        const names = new Set(COMING_SOON_CATEGORY_NAMES.map(normalizeCategoryName));
        const ids = new Set<string>();
        const page = await client.catalog.list({ types: "CATEGORY" });
        for await (const obj of page) {
            if (obj.type !== 'CATEGORY' || !obj.id) continue;
            const name = obj.categoryData?.name;
            if (name && names.has(normalizeCategoryName(name))) ids.add(obj.id);
        }

        comingSoonCache = { ids, fetchedAt: Date.now() };
        return ids;
    }

    /**
     * Every Square category as { id, name, parentName }, sorted by name, for admin pickers
     */
    static async listAllCategories(): Promise<{ id: string; name: string; parentName?: string }[]> {
        const categories: Square.CatalogObject[] = [];
        const page = await client.catalog.list({ types: "CATEGORY" });
        for await (const obj of page) {
            if (obj.type === 'CATEGORY' && obj.id) categories.push(obj);
        }

        const nameById = new Map(
            categories.map((c) => [c.id!, (c.type === 'CATEGORY' && c.categoryData?.name) || 'Untitled'])
        );
        return categories
            .map((c) => {
                const parentId = c.type === 'CATEGORY' ? c.categoryData?.parentCategory?.id : undefined;
                return { id: c.id!, name: nameById.get(c.id!)!, parentName: parentId ? nameById.get(parentId) : undefined };
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    static isComingSoon(item: Square.CatalogObject, comingSoonIds: Set<string>): boolean {
        if (item.type !== 'ITEM' || comingSoonIds.size === 0) return false;
        return item.itemData?.categories?.some((cat) => !!cat.id && comingSoonIds.has(cat.id)) ?? false;
    }

    static async listProducts(category?: string): Promise<Square.CatalogObject[]> {
        try {
            // step 1: get products (ITEMs + ITEM_VARIATIONs)
            // First get all items
            const itemsResult = await client.catalog.searchItems({ 
                productTypes: ["REGULAR"]
            });
            
            // Then get related objects with a separate call to include images
            const catalogResponse = await client.catalog.search({
                objectTypes: ["IMAGE"],
                includeRelatedObjects: true
            });
            if (!itemsResult.items) throw new Error("Failed to fetch products");

            // step 2: get item options using search()
            const optionsResult = await client.catalog.search({
                objectTypes: ["ITEM_OPTION"],
                includeRelatedObjects: true,
                query: {
                    textQuery: { keywords: ["colour"] } // customize this
                }
            });

            const itemOptions = optionsResult.objects || [];
            const relatedObjects = catalogResponse.objects || [];

            const hiddenCategoryIds = new Set(HIDDEN_CATEGORY_IDS);
            const comingSoonIds = await this.getComingSoonCategoryIds();

            // step 3: build products with options
            const products: Square.CatalogObject[] = itemsResult.items
                .filter((item) => item.type === 'ITEM')
                // Hide any product belonging to a blocked category, unless it's Coming Soon
                .filter((item) =>
                    hiddenCategoryIds.size === 0 ||
                    this.isComingSoon(item, comingSoonIds) ||
                    !item.itemData?.categories?.some((cat) => cat.id && hiddenCategoryIds.has(cat.id))
                )
                .map((item) => {
                    // Get image URLs from related objects
                    const imageUrls = this.getImageUrlsForItem(item, relatedObjects);
                    
                    return {
                        type: item.type,
                        id: item.id,
                        version: item.version !== undefined ? BigInt(item.version.toString()) : BigInt(0),
                        itemData: {
                            ...item.itemData,
                            variations: item.itemData?.variations || [],
                            // Add image URLs to the item data
                            ecom_image_uris: imageUrls,
                            coming_soon: this.isComingSoon(item, comingSoonIds)
                        },
                    };
                });

            return products;
        } catch (error) {
            console.error("Error fetching products:", error);
            throw error;
        }
    }

    /**
     * Fetch a single product by ID
     */

    static async getProductById(productId: string): Promise<Square.CatalogObjectItem> {
        try {
            const itemResult = await client.catalog.object.get({
                objectId: productId,
                includeRelatedObjects: true,
            });

            if (!itemResult.object) throw new Error("Product not found");

            const item = itemResult.object;
            const relatedObjects = itemResult.relatedObjects || [];

            if (item.type !== 'ITEM') {
                throw new Error("Catalog object is not a product");
            }

            const variations = item.itemData?.variations;

            if (!variations || variations.length === 0) {
                throw new Error("Product has no variations");
            }
            
            // Get image URLs from related objects
            const imageUrls = this.getImageUrlsForItem(item, relatedObjects);
            const comingSoonIds = await this.getComingSoonCategoryIds();

            return {
                type: item.type,
                id: item.id,
                updatedAt: item.updatedAt,
                version: item.version,
                isDeleted: item.isDeleted,
                presentAtAllLocations: item.presentAtAllLocations,
                itemData: {
                    ...item.itemData,
                    variations: variations
                        .filter(variation => variation.type === 'ITEM_VARIATION')
                        .map(variation => ({
                            ...variation,
                            itemVariationData: variation.itemVariationData,
                        })),
                    // Add image URLs to the item data
                    ecom_image_uris: imageUrls,
                    coming_soon: this.isComingSoon(item, comingSoonIds)
                },
                // Add related_objects with a different property name to avoid conflicts with Square types
                _relatedObjects: relatedObjects
            } as Square.CatalogObjectItem;
        } catch (error) {
            console.error("Error fetching product:", error);
            throw error;
        }
    }

    /**
     * Name and lowest fixed price for each of the given items, in one request.
     * Items that are missing or deleted in Square are left out of the result.
     */
    static async getItemSummaries(itemIds: string[]): Promise<Map<string, { name: string; priceCents: number | null }>> {
        const result = await client.catalog.batchGet({ objectIds: itemIds });
        const summaries = new Map<string, { name: string; priceCents: number | null }>();
        for (const object of result.objects ?? []) {
            if (object.type !== 'ITEM' || object.isDeleted || !object.itemData) continue;
            const prices = (object.itemData.variations ?? [])
                .filter((v) => v.type === 'ITEM_VARIATION' && v.itemVariationData?.pricingType === 'FIXED_PRICING')
                .map((v) => Number((v as Square.CatalogObjectItemVariation).itemVariationData?.priceMoney?.amount ?? 0))
                .filter((amount) => amount > 0);
            summaries.set(object.id, {
                name: object.itemData.name ?? '',
                priceCents: prices.length ? Math.min(...prices) : null,
            });
        }
        return summaries;
    }

    static async getCategories(categoryIds: string[]): Promise<Square.CatalogObject[]> {
        try {
            console.log("Fetching categories:", categoryIds);
            const categories = await client.catalog.batchGet({
                objectIds: categoryIds,
                includeRelatedObjects: true,
            });

            if (!categories.objects) throw new Error("Categories not found");

            // Include parent categories so the store can group by them (e.g. a "Brands" parent in Square)
            const known = new Set(categories.objects.map((c) => c.id));
            const parentIds = Array.from(new Set(
                categories.objects
                    .map((c) => (c.type === 'CATEGORY' ? c.categoryData?.parentCategory?.id : undefined))
                    .filter((id): id is string => !!id && !known.has(id))
            ));
            if (parentIds.length === 0) return categories.objects;

            const parents = await client.catalog.batchGet({ objectIds: parentIds });
            return [...categories.objects, ...(parents.objects ?? [])];
        } catch (error) {
            console.error("Error fetching categories:", error);
            throw error;
        }
    }

    static async getDiscountData(): Promise<any[]> {
        try {
            const discountsResult = await client.catalog.search({
                objectTypes: ["PRICING_RULE"],
                includeRelatedObjects: true,
            });

            if (!discountsResult.relatedObjects) throw new Error("Failed to fetch discounts");

            let productSet = discountsResult.relatedObjects
                .filter((object) => object.type === 'PRODUCT_SET')
                .map((object => ({
                    productIds: object.productSetData?.productIdsAny || [],
                    id: object.id,
                })));

            let discountData = discountsResult.relatedObjects
                .filter((discount) => discount.type === 'DISCOUNT')
                .map((discount) => ({
                    id: discount.id,
                    discountType: discount.discountData?.discountType,
                    amount: discount.discountData?.amountMoney?.amount,
                    percentage: discount.discountData?.percentage,
                }));

            return discountData;
        } catch (error) {
            console.error("Error fetching discounts:", error);
            throw error;
        }
    }
}
