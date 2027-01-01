import {
    collection,
    doc,
    getDoc,
    getDocs,
    updateDoc,
    query,
    where,
    orderBy,
    serverTimestamp
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../lib/firebase';
import { errorCode, errorMessage } from '../lib/errors';
import type { Order } from '../types';

/*
 * CODIGO DA LOJA — conversao MECANICA, sem refinamento (OS_REFACTOR_002, item 4
 * do escopo). A Fase 4 reescreve este modulo inteiro, entao os tipos abaixo
 * existem para compilar em `strict` e passar nos testes, nao para modelar o
 * dominio de pedido. Nao estender, nao "melhorar".
 */

/** O que o cliente manda para a Cloud Function `createOrder`. */
export interface CreateOrderInput {
    items: Array<{ productId: string; quantity: number }>;
    customer: Record<string, unknown>;
    shippingAddress: Record<string, unknown>;
    paymentMethod?: string;
}

/** O que a Cloud Function `createOrder` devolve. */
export interface CreateOrderResult {
    orderId: string;
    finalTotal: number;
}

/** Entrada do historico de status gravada em `statusHistory`. */
export interface StatusHistoryEntry {
    status: string;
    timestamp: Date;
    changedBy: string;
    reason?: string;
}

/** Dados de pagamento aplicados por `updateOrderPayment`. */
export interface OrderPaymentData {
    status?: string;
    gatewayTransactionId?: string | null;
    gatewayPaymentId?: string | null;
    pix?: unknown;
    boleto?: unknown;
    card?: unknown;
}

/** Filtros aceitos por `getAllOrders`. */
export interface OrderFilters {
    status?: string;
    paymentMethod?: string;
}

/** Campos que `adminUpdateOrder` aceita alterar. */
export interface AdminOrderPatch {
    orderStatus?: string;
    tracking?: string | null;
    internalNotes?: string | null;
}

/** Agregado devolvido por `getOrderStats`. */
export interface OrderStats {
    total: number;
    pending: number;
    paid: number;
    processing: number;
    shipped: number;
    delivered: number;
    cancelled: number;
    totalRevenue: number;
    paidRevenue: number;
    [status: string]: number;
}

const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'];

function normalizeOrderStatus(status: unknown): string {
    const s = String(status || '').trim();
    if (!ORDER_STATUSES.includes(s)) {
        throw new Error(`Status inválido: "${status}". Use: ${ORDER_STATUSES.join(', ')}`);
    }
    return s;
}

function addStatusHistoryEntry(
    order: Record<string, unknown> | undefined,
    entry: { status: string; changedBy?: string; reason?: string }
): StatusHistoryEntry[] {
    const current: StatusHistoryEntry[] = Array.isArray(order?.statusHistory)
        ? (order.statusHistory as StatusHistoryEntry[])
        : [];
    return [
        ...current,
        {
            status: entry.status,
            timestamp: new Date(),
            changedBy: entry.changedBy || 'system',
            ...(entry.reason ? { reason: entry.reason } : {})
        }
    ];
}

/**
 * Cria um novo pedido NO SERVIDOR.
 *
 * O cliente envia apenas `items: [{ productId, quantity }]` + `customer` +
 * `shippingAddress` + `paymentMethod`. Preços, subtotal e total são calculados
 * pela Cloud Function `createOrder` a partir dos preços gravados em `products`
 * — nunca enviados pelo cliente. Fecha a V-02 (price tampering via carrinho).
 *
 * @param orderData - Dados do pedido
 */
export async function createOrder(orderData: CreateOrderInput): Promise<CreateOrderResult> {
    try {
        if (!orderData.items || orderData.items.length === 0) {
            throw new Error('Pedido deve conter pelo menos um item');
        }

        if (!orderData.customer) {
            throw new Error('Dados do cliente são obrigatórios');
        }

        if (!orderData.shippingAddress) {
            throw new Error('Endereço de entrega é obrigatório');
        }

        const createOrderCall = httpsCallable(functions, 'createOrder');
        const result = await createOrderCall({
            items: orderData.items.map(item => ({
                productId: item.productId,
                quantity: item.quantity
            })),
            customer: orderData.customer,
            shippingAddress: orderData.shippingAddress,
            paymentMethod: orderData.paymentMethod
        });

        const data = result.data as Partial<CreateOrderResult>;
        return {
            orderId: data.orderId as string,
            finalTotal: data.finalTotal as number
        };
    } catch (error) {
        console.error('Erro ao criar pedido:', error);

        if (errorCode(error) === 'functions/unauthenticated') {
            throw new Error('Você precisa estar logado para finalizar a compra');
        }
        if (errorCode(error) === 'functions/not-found') {
            throw new Error(errorMessage(error) || 'Produto não encontrado');
        }
        if (errorCode(error) === 'functions/invalid-argument') {
            throw new Error(errorMessage(error) || 'Dados inválidos');
        }
        if (errorCode(error) === 'functions/failed-precondition') {
            throw new Error(errorMessage(error) || 'Não foi possível criar o pedido');
        }
        const message = errorMessage(error);
        if (message) {
            throw new Error(message);
        }
        throw error;
    }
}

/**
 * Busca um pedido específico por ID
 * 
 * @param orderId - ID do pedido
 */
export async function getOrder(orderId: string): Promise<Order | null> {
    try {
        const orderRef = doc(db, 'orders', orderId);
        const orderSnap = await getDoc(orderRef);

        if (orderSnap.exists()) {
            return {
                id: orderSnap.id,
                ...orderSnap.data()
            };
        }

        return null;
    } catch (error) {
        console.error('Erro ao buscar pedido:', error);
        throw error;
    }
}

/**
 * Busca todos os pedidos de um usuário
 * 
 * @param userId - ID do usuário
 */
export async function getUserOrders(userId: string): Promise<Order[]> {
    try {
        const ordersRef = collection(db, 'orders');
        const q = query(
            ordersRef,
            where('userId', '==', userId),
            orderBy('createdAt', 'desc')
        );

        const querySnapshot = await getDocs(q);
        return querySnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
    } catch (error) {
        console.error('Erro ao buscar pedidos do usuário:', error);
        throw error;
    }
}

/**
 * Atualiza o status de um pedido
 * 
 * IMPORTANTE: Esta função deve ser usada apenas com validação adequada.
 * A atualização de status após pagamento deve ser feita via Cloud Functions.
 * 
 * @param orderId - ID do pedido
 * @param newStatus - Novo status
 * @param changedBy - ID do usuário/sistema que fez a mudança
 */
export async function updateOrderStatus(
    orderId: string,
    newStatus: string,
    changedBy = 'system'
): Promise<void> {
    try {
        const orderRef = doc(db, 'orders', orderId);
        const orderSnap = await getDoc(orderRef);

        if (!orderSnap.exists()) {
            throw new Error('Pedido não encontrado');
        }

        const currentData = orderSnap.data() as Omit<Order, 'id'>;
        const statusHistory = (currentData.statusHistory as StatusHistoryEntry[] | undefined) || [];

        // Criar novo histórico - usar new Date() pois serverTimestamp() não funciona dentro de arrays
        const newHistory = [
            ...statusHistory,
            {
                status: newStatus,
                timestamp: new Date(), // new Date() será convertido para Firestore Timestamp automaticamente
                changedBy: changedBy
            }
        ];

        await updateDoc(orderRef, {
            orderStatus: newStatus,
            statusHistory: newHistory,
            updatedAt: serverTimestamp()
        });
    } catch (error) {
        console.error('Erro ao atualizar status do pedido:', error);
        throw error;
    }
}

/**
 * Atualiza informações de pagamento do pedido
 * 
 * IMPORTANTE: Esta função deve ser usada apenas com validação adequada.
 * A atualização de pagamento deve ser feita via Cloud Functions após webhook.
 * 
 * @param orderId - ID do pedido
 * @param paymentData - Dados do pagamento
 */
export async function updateOrderPayment(
    orderId: string,
    paymentData: OrderPaymentData
): Promise<void> {
    try {
        const orderRef = doc(db, 'orders', orderId);

        await updateDoc(orderRef, {
            'payment.status': paymentData.status,
            'payment.gatewayTransactionId': paymentData.gatewayTransactionId || null,
            'payment.gatewayPaymentId': paymentData.gatewayPaymentId || null,
            'payment.pix': paymentData.pix || null,
            'payment.boleto': paymentData.boleto || null,
            'payment.card': paymentData.card || null,
            'payment.approvedAt': paymentData.status === 'approved' ? serverTimestamp() : null,
            'payment.rejectedAt': paymentData.status === 'rejected' ? serverTimestamp() : null,
            orderStatus: paymentData.status === 'approved' ? 'paid' : 'pending',
            updatedAt: serverTimestamp()
        });

        // Adicionar ao histórico se status mudou
        if (paymentData.status === 'approved') {
            const orderSnap = await getDoc(orderRef);
            const currentData = orderSnap.data() as Omit<Order, 'id'> | undefined;
            const statusHistory = (currentData?.statusHistory as StatusHistoryEntry[] | undefined) || [];

            // Criar novo histórico - usar new Date() pois serverTimestamp() não funciona dentro de arrays
            const newHistory = [
                ...statusHistory,
                {
                    status: 'paid',
                    timestamp: new Date(), // new Date() será convertido para Firestore Timestamp automaticamente
                    changedBy: 'system'
                }
            ];

            // Atualizar histórico com new Date() - não podemos usar serverTimestamp() dentro de arrays
            await updateDoc(orderRef, {
                statusHistory: newHistory
            });
        }
    } catch (error) {
        console.error('Erro ao atualizar pagamento do pedido:', error);
        throw error;
    }
}

export async function getAllOrders(filters: OrderFilters = {}): Promise<Order[]> {
    try {
        const ordersRef = collection(db, 'orders');
        let q = query(ordersRef, orderBy('createdAt', 'desc'));

        if (filters.status && filters.status !== 'all') {
            q = query(ordersRef, where('orderStatus', '==', filters.status), orderBy('createdAt', 'desc'));
        }

        if (filters.paymentMethod && filters.paymentMethod !== 'all') {
            q = query(ordersRef, where('payment.method', '==', filters.paymentMethod), orderBy('createdAt', 'desc'));
        }

        const querySnapshot = await getDocs(q);
        return querySnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
    } catch (error) {
        console.error('Erro ao buscar todos os pedidos:', error);
        throw error;
    }
}

export async function getOrderStats(): Promise<OrderStats> {
    try {
        const ordersRef = collection(db, 'orders');
        const allOrders = await getDocs(ordersRef);

        const stats: OrderStats = {
            total: allOrders.size,
            pending: 0,
            paid: 0,
            processing: 0,
            shipped: 0,
            delivered: 0,
            cancelled: 0,
            totalRevenue: 0,
            paidRevenue: 0
        };

        allOrders.forEach(doc => {
            const order = doc.data() as Omit<Order, 'id'> & {
                orderStatus?: string;
                finalTotal?: number;
            };
            const orderStatus = String(order.orderStatus);
            stats[orderStatus] = (stats[orderStatus] || 0) + 1;
            stats.totalRevenue += order.finalTotal || 0;
            if (order.orderStatus === 'paid' || order.orderStatus === 'processing' ||
                order.orderStatus === 'shipped' || order.orderStatus === 'delivered') {
                stats.paidRevenue += order.finalTotal || 0;
            }
        });

        return stats;
    } catch (error) {
        console.error('Erro ao buscar estatísticas:', error);
        throw error;
    }
}

export async function cancelOrder(orderId: string, userId: string): Promise<{ success: true }> {
    try {
        const orderRef = doc(db, 'orders', orderId);
        const orderSnap = await getDoc(orderRef);

        if (!orderSnap.exists()) {
            throw new Error('Pedido não encontrado');
        }

        const order = orderSnap.data() as Omit<Order, 'id'> & { orderStatus?: string };

        if (order.userId !== userId) {
            throw new Error('Você não tem permissão para cancelar este pedido');
        }

        if (order.orderStatus !== 'pending') {
            throw new Error('Apenas pedidos pendentes podem ser cancelados');
        }

        const statusHistory = (order.statusHistory as StatusHistoryEntry[] | undefined) || [];
        const newHistory = [
            ...statusHistory,
            {
                status: 'cancelled',
                timestamp: new Date(),
                changedBy: userId,
                reason: 'Cancelado pelo cliente'
            }
        ];

        await updateDoc(orderRef, {
            orderStatus: 'cancelled',
            statusHistory: newHistory,
            cancelledAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });

        return { success: true };
    } catch (error) {
        console.error('Erro ao cancelar pedido:', error);
        throw error;
    }
}

/**
 * Atualização administrativa do pedido (apenas admin)
 * Permite alterar orderStatus, tracking e internalNotes.
 */
export async function adminUpdateOrder(
    orderId: string,
    patch: AdminOrderPatch | null | undefined,
    adminId = 'system'
): Promise<{ success: true }> {
    try {
        if (!orderId) throw new Error('orderId é obrigatório');
        const orderRef = doc(db, 'orders', orderId);
        const orderSnap = await getDoc(orderRef);

        if (!orderSnap.exists()) {
            throw new Error('Pedido não encontrado');
        }

        const order = orderSnap.data() as Omit<Order, 'id'> & { orderStatus?: string };
        const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };

        if (patch?.orderStatus !== undefined) {
            const newStatus = normalizeOrderStatus(patch.orderStatus);
            updates.orderStatus = newStatus;

            // Registrar no histórico apenas se mudou de fato
            if (newStatus !== order.orderStatus) {
                updates.statusHistory = addStatusHistoryEntry(order as Record<string, unknown>, {
                    status: newStatus,
                    changedBy: adminId,
                    reason: 'Atualizado pelo admin'
                });
            }
        }

        if (patch?.tracking !== undefined) {
            const tracking = patch.tracking === null ? null : String(patch.tracking).trim();
            updates.tracking = tracking || null;
        }

        if (patch?.internalNotes !== undefined) {
            const notes = patch.internalNotes === null ? null : String(patch.internalNotes);
            updates.internalNotes = notes?.trim() ? notes.trim() : null;
        }

        await updateDoc(orderRef, updates);
        return { success: true };
    } catch (error) {
        console.error('Erro ao atualizar pedido (admin):', error);
        throw error;
    }
}
