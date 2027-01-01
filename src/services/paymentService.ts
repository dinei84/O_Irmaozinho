import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { errorCode, errorMessage } from '../lib/errors';

/*
 * CODIGO DA LOJA — conversao MECANICA, sem refinamento (OS_REFACTOR_002, item 4
 * do escopo). A Fase 4 reescreve este modulo.
 */

/** Resposta da Cloud Function `createPaymentIntent`, como o SPA a le. */
interface PaymentIntentResponse {
    success?: boolean;
    paymentId?: string;
    pix?: { qrCode?: string; qrCodeBase64?: string; expiresAt?: string };
    boleto?: {
        pdfUrl?: string;
        barcode?: string;
        barcodeFormatted?: string;
        dueDate?: string;
    };
    card?: { status?: string } | null;
}

export interface PixPaymentIntent {
    qrCode: string | undefined;
    qrCodeBase64: string | undefined;
    expiresAt: string | undefined;
}

export interface BoletoPaymentIntent {
    pdfUrl: string | undefined;
    barcode: string | undefined;
    barcodeFormatted: string | undefined;
    dueDate: string | undefined;
}

export interface CardPaymentIntent {
    success: true;
    status: string;
    paymentId: string | undefined;
    card: { status?: string } | null;
}

/**
 * Serviço para interagir com pagamentos via Cloud Functions
 *
 * IMPORTANTE: Todo processamento de pagamento é feito via Cloud Functions
 * para garantir segurança e conformidade.
 */

function handlePaymentError(error: unknown): never {
    console.error('Erro no pagamento:', error);

    if (errorCode(error) === 'functions/unauthenticated') {
        throw new Error('Você precisa estar logado para fazer um pagamento');
    }
    if (errorCode(error) === 'functions/permission-denied') {
        throw new Error('Você não tem permissão para realizar esta operação');
    }
    if (errorCode(error) === 'functions/not-found') {
        throw new Error('Pedido não encontrado');
    }
    if (errorCode(error) === 'functions/already-exists') {
        throw new Error('Pagamento já foi criado para este pedido');
    }
    if (errorCode(error) === 'functions/invalid-argument') {
        throw new Error(errorMessage(error) || 'Dados inválidos');
    }
    const message = errorMessage(error);
    if (message) {
        throw new Error(message);
    }
    throw new Error('Erro ao processar pagamento. Tente novamente.');
}

/**
 * Cria intenção de pagamento PIX
 *
 * O valor cobrado NÃO é enviado pelo cliente: a Cloud Function o lê do pedido
 * no Firestore (finalTotal). Ver docs/seguranca/AUDITORIA_SEGURANCA.md (V-01).
 *
 * @param orderId - ID do pedido
 */
export async function createPixPaymentIntent(orderId: string): Promise<PixPaymentIntent> {
    try {
        const createPaymentIntent = httpsCallable(functions, 'createPaymentIntent');
        const result = await createPaymentIntent({
            orderId,
            paymentMethod: 'pix'
        });

        const data = result.data as PaymentIntentResponse;
        if (data.success && data.pix) {
            return {
                qrCode: data.pix.qrCode,
                qrCodeBase64: data.pix.qrCodeBase64,
                expiresAt: data.pix.expiresAt
            };
        }
        throw new Error('Resposta inválida do servidor');
    } catch (error) {
        handlePaymentError(error); // handlePaymentError sempre lança, então não precisa return
    }
}

/**
 * Cria intenção de pagamento por Boleto
 *
 * O valor cobrado é lido do pedido no servidor, não enviado pelo cliente (V-01).
 *
 * @param orderId - ID do pedido
 */
export async function createBoletoPaymentIntent(orderId: string): Promise<BoletoPaymentIntent> {
    try {
        const createPaymentIntent = httpsCallable(functions, 'createPaymentIntent');
        const result = await createPaymentIntent({
            orderId,
            paymentMethod: 'boleto'
        });

        const data = result.data as PaymentIntentResponse;
        if (data.success && data.boleto) {
            return {
                pdfUrl: data.boleto.pdfUrl,
                barcode: data.boleto.barcode,
                barcodeFormatted: data.boleto.barcodeFormatted,
                dueDate: data.boleto.dueDate
            };
        }
        throw new Error('Resposta inválida do servidor');
    } catch (error) {
        handlePaymentError(error); // handlePaymentError sempre lança, então não precisa return
    }
}

/**
 * Cria intenção de pagamento por Cartão de Crédito
 *
 * O valor cobrado é lido do pedido no servidor, não enviado pelo cliente (V-01).
 *
 * @param orderId - ID do pedido
 * @param token - Token do cartão (Mercado Pago SDK)
 * @param installments - Número de parcelas
 */
export async function createCardPaymentIntent(
    orderId: string,
    token: string,
    installments: number | string = 1
): Promise<CardPaymentIntent> {
    try {
        const createPaymentIntent = httpsCallable(functions, 'createPaymentIntent');
        const result = await createPaymentIntent({
            orderId,
            paymentMethod: 'credit_card',
            token: String(token).trim(),
            installments: Math.max(1, Math.min(12, parseInt(String(installments), 10) || 1))
        });

        const data = result.data as PaymentIntentResponse;
        if (data.success) {
            return {
                success: true,
                status: data.card?.status ?? 'approved',
                paymentId: data.paymentId,
                card: data.card || null
            };
        }
        throw new Error('Resposta inválida do servidor');
    } catch (error) {
        handlePaymentError(error); // handlePaymentError sempre lança, então não precisa return
    }
}

/**
 * Verifica o status de um pagamento
 *
 * @param orderId - ID do pedido
 */
export async function checkPaymentStatus(
    orderId: string
): Promise<{ status?: string; orderStatus?: string }> {
    try {
        const checkStatus = httpsCallable(functions, 'checkPaymentStatus');
        const result = await checkStatus({ orderId });
        return result.data as { status?: string; orderStatus?: string };
    } catch (error) {
        console.error('Erro ao verificar status do pagamento:', error);
        throw error;
    }
}
