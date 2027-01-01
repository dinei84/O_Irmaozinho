import { useState, useEffect, useCallback } from 'react';
import { errorMessage } from '../lib/errors';

/*
 * CODIGO DA LOJA — conversao MECANICA (OS_REFACTOR_002, item 4). A Fase 4
 * reescreve o checkout, e com ele este hook.
 */

/** Instancia do SDK do Mercado Pago, limitada ao que este hook usa. */
interface MercadoPagoSdk {
    createCardToken: (data: Record<string, string>) => Promise<unknown>;
}

interface MercadoPagoConstructor {
    new (publicKey: string): MercadoPagoSdk;
}

declare global {
    interface Window {
        MercadoPago?: MercadoPagoConstructor;
    }
}

/** Campos do formulario de cartao lidos por `createCardToken`. */
export interface CardTokenInput {
    cardNumber: string;
    cardholderName?: string;
    cardExpirationMonth?: string;
    cardExpirationYear?: string;
    securityCode?: string;
    identificationNumber?: string;
}

export interface UseMercadoPagoResult {
    mp: MercadoPagoSdk | null;
    loading: boolean;
    error: string | null;
    createCardToken: (cardData: CardTokenInput) => Promise<string>;
}

const MP_SCRIPT = 'https://sdk.mercadopago.com/js/v2';
const SCRIPT_ID = 'mercadopago-sdk';

/**
 * Carrega o script do Mercado Pago e retorna uma instância inicializada.
 * Usado para tokenização de cartão no frontend (CardPaymentForm).
 *
 * @param publicKey - VITE_MERCADOPAGO_PUBLIC_KEY
 */
export function useMercadoPago(publicKey?: string): UseMercadoPagoResult {
    const [mp, setMp] = useState<MercadoPagoSdk | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!publicKey) {
            setError('Chave pública do Mercado Pago não configurada (VITE_MERCADOPAGO_PUBLIC_KEY).');
            setLoading(false);
            return;
        }

        const existing = document.getElementById(SCRIPT_ID);
        if (existing) {
            try {
                if (window.MercadoPago) {
                    setMp(new window.MercadoPago(publicKey));
                }
            } catch (e) {
                setError(errorMessage(e) || 'Erro ao inicializar Mercado Pago.');
            }
            setLoading(false);
            return;
        }

        const script = document.createElement('script');
        script.id = SCRIPT_ID;
        script.src = MP_SCRIPT;
        script.async = true;
        script.onload = () => {
            try {
                // Sem guarda, de proposito: o ramo do script ja existente tem
                // `if (window.MercadoPago)`, este NAO tinha. Se o SDK nao
                // estiver disponivel, `new undefined(...)` lanca TypeError e cai
                // no `catch` abaixo, que e exatamente o que acontecia antes.
                const MercadoPagoCtor = window.MercadoPago as MercadoPagoConstructor;
                setMp(new MercadoPagoCtor(publicKey));
            } catch (e) {
                setError(errorMessage(e) || 'Erro ao inicializar Mercado Pago.');
            }
            setLoading(false);
        };
        script.onerror = () => {
            setError('Falha ao carregar SDK do Mercado Pago.');
            setLoading(false);
        };
        document.body.appendChild(script);

        // Não remover o script no cleanup - pode ser usado por outros componentes
        // O script será reutilizado se o componente remontar
        return () => {
            // Cleanup apenas se necessário (ex: mudança de publicKey)
            // Por enquanto, deixamos o script no DOM para reutilização
        };
    }, [publicKey]);

    const createCardToken = useCallback(
        async (cardData: CardTokenInput): Promise<string> => {
            if (!mp) throw new Error('Mercado Pago não inicializado.');
            const result = await mp.createCardToken({
                cardNumber: String(cardData.cardNumber).replace(/\D/g, ''),
                cardholderName: String(cardData.cardholderName || '').trim(),
                cardExpirationMonth: String(cardData.cardExpirationMonth || '').padStart(2, '0'),
                cardExpirationYear: String(cardData.cardExpirationYear || '').slice(-2),
                securityCode: String(cardData.securityCode || '').replace(/\D/g, ''),
                identificationType: 'CPF',
                identificationNumber: String(cardData.identificationNumber || '').replace(/\D/g, '')
            });
            const token = result as
                | { id?: string; body?: { id?: string } }
                | undefined;
            const id = typeof result === 'string' ? result : (token?.id ?? token?.body?.id);
            if (!id) throw new Error('Token do cartão não retornado pelo Mercado Pago.');
            return id;
        },
        [mp]
    );

    return { mp, loading, error, createCardToken };
}
