import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { Product } from '../types';

/** Item no carrinho: o produto mais a quantidade escolhida. */
export interface CartItem extends Product {
    quantity: number;
}

/** Valor exposto pelo contexto do carrinho. */
export interface CartContextValue {
    cartItems: CartItem[];
    cartCount: number;
    cartTotal: number;
    isCartOpen: boolean;
    addToCart: (product: Product, quantity?: number) => void;
    removeFromCart: (productId: string) => void;
    updateQuantity: (productId: string, newQuantity: number) => void;
    clearCart: () => void;
    openCart: () => void;
    closeCart: () => void;
}

export interface CartProviderProps {
    children?: ReactNode;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function useCart(): CartContextValue {
    const context = useContext(CartContext);
    if (!context) {
        throw new Error('useCart must be used within CartProvider');
    }
    return context;
}

export function CartProvider({ children }: CartProviderProps) {
    const [cartItems, setCartItems] = useState<CartItem[]>([]);
    const [isCartOpen, setIsCartOpen] = useState(false);

    useEffect(() => {
        const savedCart = localStorage.getItem('cart');
        if (savedCart) {
            try {
                setCartItems(JSON.parse(savedCart) as CartItem[]);
            } catch (err) {
                console.error('Error loading cart:', err);
            }
        }
    }, []);

    useEffect(() => {
        localStorage.setItem('cart', JSON.stringify(cartItems));
    }, [cartItems]);

    function addToCart(product: Product, quantity = 1): void {
        setCartItems(prevItems => {
            const existingItem = prevItems.find(item => item.id === product.id);

            if (existingItem) {
                return prevItems.map(item =>
                    item.id === product.id
                        ? { ...item, quantity: item.quantity + quantity }
                        : item
                );
            } else {
                return [...prevItems, { ...product, quantity }];
            }
        });
        setIsCartOpen(true);
    }

    function removeFromCart(productId: string): void {
        setCartItems(prevItems => prevItems.filter(item => item.id !== productId));
    }

    function updateQuantity(productId: string, newQuantity: number): void {
        if (newQuantity <= 0) {
            removeFromCart(productId);
            return;
        }

        setCartItems(prevItems =>
            prevItems.map(item =>
                item.id === productId
                    ? { ...item, quantity: newQuantity }
                    : item
            )
        );
    }

    function clearCart(): void {
        setCartItems([]);
    }

    function openCart(): void {
        setIsCartOpen(true);
    }

    function closeCart(): void {
        setIsCartOpen(false);
    }

    const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0);
    const cartTotal = cartItems.reduce((total, item) => total + (Number(item.price) * item.quantity), 0);

    const value: CartContextValue = {
        cartItems,
        cartCount,
        cartTotal,
        isCartOpen,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        openCart,
        closeCart
    };

    return (
        <CartContext.Provider value={value}>
            {children}
        </CartContext.Provider>
    );
}
