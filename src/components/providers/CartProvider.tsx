"use client";

import type { ReactNode} from 'react';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Square } from 'square';
import type { CartItem } from '@/types/product';
import { showToast } from '@/components/ui/Toast';

interface CartContextType {
    cart: CartItem[];
    addToCart: (product: Square.CatalogObjectItem, quantity: number, selectedVariation: Square.CatalogObjectItemVariation | null) => void;
    removeFromCart: (productId: string, variationId: string | null) => void;
    updateQuantity: (productId: string, variationId: string | null, newQuantity: number) => void;
    clearCart: () => void;
    getCartTotal: () => number;
    isCartOpen: boolean;
    openCart: () => void;
    closeCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
    const [cart, setCart] = useState<CartItem[]>([]);
    const [hasLoadedCart, setHasLoadedCart] = useState(false);
    const [isCartOpen, setIsCartOpen] = useState(false);
    const openCart = () => setIsCartOpen(true);
    const closeCart = () => setIsCartOpen(false);

    useEffect(() => {
        const savedCart = localStorage.getItem('cart');
        if (savedCart) {
            try {
                const parsedCart: unknown = JSON.parse(savedCart);
                if (!Array.isArray(parsedCart)) return;
                // Old carts held raw Square objects with BigInt prices; those entries are intentionally dropped.
                const validCart = parsedCart.filter((item): item is CartItem => {
                    if (typeof item !== 'object' || item === null) return false;
                    const line = item as Partial<CartItem>;
                    return typeof line.productId === 'string' &&
                        typeof line.name === 'string' &&
                        Array.isArray(line.categoryIds) &&
                        typeof line.quantity === 'number' && line.quantity > 0 &&
                        typeof line.price === 'number' && line.price > 0;
                });
                setCart(validCart);
            } catch (error) {
                console.error('Failed to parse cart from localStorage:', error);
                localStorage.removeItem('cart');
            }
        }
        setHasLoadedCart(true);
    }, []);

    useEffect(() => {
        if (hasLoadedCart) localStorage.setItem('cart', JSON.stringify(cart));
    }, [cart, hasLoadedCart]);

    const addToCart = (product: Square.CatalogObjectItem, quantity: number, selectedVariation: Square.CatalogObjectItemVariation | null) => {
        // Validate price before adding to cart
        const priceAmount = selectedVariation?.itemVariationData?.priceMoney?.amount;
        if (!priceAmount || Number(priceAmount) <= 0) {
            showToast({ 
                title: 'Cannot Add to Cart', 
                description: 'This item is not available for purchase or has invalid pricing.', 
                status: 'error' 
            });
            return;
        }

        setCart(prevCart => {
            const existingItemIndex = prevCart.findIndex(
                item => item.productId === product.id && item.variationId === (selectedVariation?.id ?? null)
            );

            if (existingItemIndex !== -1) {
                return prevCart.map((item, index) =>
                    index === existingItemIndex ? { ...item, quantity: item.quantity + quantity } : item
                );
            } 
                const itemData = product.itemData;
                const categoryIds = new Set<string>();
                for (const category of itemData?.categories ?? []) {
                    if (category.id) categoryIds.add(category.id);
                }
                if (itemData?.categoryId) categoryIds.add(itemData.categoryId);
                const imageUris = (itemData as { ecom_image_uris?: unknown } | undefined)?.ecom_image_uris;
                return [...prevCart, {
                    productId: product.id,
                    variationId: selectedVariation?.id ?? null,
                    name: itemData?.name ?? 'Product',
                    variationName: selectedVariation?.itemVariationData?.name ?? null,
                    imageUrl: Array.isArray(imageUris) && typeof imageUris[0] === 'string' ? imageUris[0] : undefined,
                    categoryIds: Array.from(categoryIds),
                    quantity,
                    price: Number(priceAmount) / 100,
                }];
            
        });
    };

    const removeFromCart = (productId: string, variationId: string | null) => {
        setCart(prevCart =>
            prevCart.filter(
                item => !(item.productId === productId && item.variationId === variationId)
            )
        );
    };

    const updateQuantity = (productId: string, variationId: string | null, newQuantity: number) => {
        if (newQuantity < 1) {
            removeFromCart(productId, variationId);
            return;
        }

        setCart(prevCart =>
            prevCart.map(item =>
                item.productId === productId && item.variationId === variationId
                    ? { ...item, quantity: newQuantity }
                    : item
            )
        );
    };

    const clearCart = useCallback(() => {
        setCart([]);
    }, []);

    const getCartTotal = () => {
        return cart.reduce((total, item) => total + item.price * item.quantity, 0);
    };

    const value = {
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        getCartTotal,
        isCartOpen,
        openCart,
        closeCart,
    };

    return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCartContext() {
    const context = useContext(CartContext);
    if (context === undefined) {
        throw new Error('useCartContext must be used within a CartProvider');
    }
    return context;
}
