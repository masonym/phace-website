export interface ProductColor {
  name: string;
  hex: string;
}

/** Serializable cart line. Square catalog objects are normalized at add-to-cart time because they contain BigInt values. */
export interface CartItem {
  productId: string;
  variationId: string | null;
  name: string;
  variationName: string | null;
  imageUrl?: string;
  categoryIds: string[];
  quantity: number;
  /** Unit price in dollars, captured for display only. Server-side checkout reprices from the catalog. */
  price: number;
}
