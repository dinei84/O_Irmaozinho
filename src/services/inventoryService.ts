// ATENCAO (OS_REFACTOR_002): o import era `'../config/firebase'`, um caminho que
// NUNCA existiu neste repositorio (nao ha `src/config/`), e nenhum modulo do SPA
// importa este arquivo — ele e codigo morto desde o commit que o criou
// (`ee2858a`, 2026-01-30). Sem corrigir o caminho, este arquivo nao compila e o
// DoD 4 (typecheck limpo) nao fecha. O caminho foi apontado para
// `'../lib/firebase'`, que e o unico modulo de Firebase que existe e o que todos
// os outros services usam. Nenhum comportamento alcancavel muda, porque nada
// importa este modulo. Registrado como divida no relatorio da OS — candidato a
// remocao, que e decisao de escopo e nao cabe nesta OS.
import { db } from '../lib/firebase';
import { doc, getDoc, updateDoc, increment, runTransaction } from 'firebase/firestore';
import { errorMessage } from '../lib/errors';
import type { Product } from '../types';

/** Item de pedido como este modulo o le: so productId, quantity e o nome. */
export interface StockItem {
    productId: string;
    quantity: number;
    name?: string;
}

/** Entrada de erro acumulada pelos tres metodos. Campos variam por caso. */
export interface StockError {
    productId?: string;
    productName?: string;
    requested?: number;
    available?: number;
    error?: string;
}

export interface ReduceStockResult {
    success: boolean;
    updated: Array<{
        productId: string;
        productName?: string;
        reduced: number;
        previousStock: number;
        newStock: number;
    }>;
    errors: StockError[];
}

export interface RestoreStockResult {
    success: boolean;
    restored: Array<{
        productId: string;
        productName?: string;
        restored: number;
        previousStock: number;
        newStock: number;
    }>;
    errors: StockError[];
}

export interface StockAvailability {
    available: boolean;
    items: Array<{
        productId: string;
        productName?: string;
        requested?: number;
        available: boolean;
        currentStock?: number;
        reason?: string;
    }>;
}

/**
 * Reduz o estoque de produtos após aprovação de pagamento
 * Usa transação para garantir atomicidade
 * 
 * @param items - Array de itens do pedido [{productId, quantity}]
 */
export async function reduceStock(items: StockItem[]): Promise<ReduceStockResult> {
    const results: ReduceStockResult = {
        success: true,
        updated: [],
        errors: []
    };

    try {
        await runTransaction(db, async (transaction) => {
            const productRefs = items.map(item => doc(db, 'products', item.productId));
            const productDocs = await Promise.all(
                productRefs.map(ref => transaction.get(ref))
            );

            for (let i = 0; i < items.length; i++) {
                const item = items[i]!;
                const productDoc = productDocs[i]!;
                const productRef = productRefs[i]!;

                if (!productDoc.exists()) {
                    results.errors.push({
                        productId: item.productId,
                        error: 'Produto não encontrado'
                    });
                    continue;
                }

                const product = productDoc.data() as Omit<Product, 'id'>;
                const currentStock = product.stock || 0;

                if (currentStock < item.quantity) {
                    results.errors.push({
                        productId: item.productId,
                        productName: item.name,
                        requested: item.quantity,
                        available: currentStock,
                        error: 'Estoque insuficiente'
                    });
                    continue;
                }

                transaction.update(productRef, {
                    stock: increment(-item.quantity),
                    updatedAt: new Date()
                });

                results.updated.push({
                    productId: item.productId,
                    productName: item.name,
                    reduced: item.quantity,
                    previousStock: currentStock,
                    newStock: currentStock - item.quantity
                });
            }

            if (results.errors.length > 0) {
                throw new Error('Falha ao reduzir estoque de alguns produtos');
            }
        });

        return results;
    } catch (error) {
        console.error('Erro ao reduzir estoque:', error);
        results.success = false;
        return results;
    }
}

/**
 * Restaura o estoque de produtos (ex: cancelamento de pedido)
 * 
 * @param items - Array de itens do pedido [{productId, quantity}]
 */
export async function restoreStock(items: StockItem[]): Promise<RestoreStockResult> {
    const results: RestoreStockResult = {
        success: true,
        restored: [],
        errors: []
    };

    try {
        await runTransaction(db, async (transaction) => {
            const productRefs = items.map(item => doc(db, 'products', item.productId));
            const productDocs = await Promise.all(
                productRefs.map(ref => transaction.get(ref))
            );

            for (let i = 0; i < items.length; i++) {
                const item = items[i]!;
                const productDoc = productDocs[i]!;
                const productRef = productRefs[i]!;

                if (!productDoc.exists()) {
                    results.errors.push({
                        productId: item.productId,
                        error: 'Produto não encontrado'
                    });
                    continue;
                }

                const product = productDoc.data() as Omit<Product, 'id'>;
                const currentStock = product.stock || 0;

                transaction.update(productRef, {
                    stock: increment(item.quantity),
                    updatedAt: new Date()
                });

                results.restored.push({
                    productId: item.productId,
                    productName: item.name,
                    restored: item.quantity,
                    previousStock: currentStock,
                    newStock: currentStock + item.quantity
                });
            }
        });

        return results;
    } catch (error) {
        console.error('Erro ao restaurar estoque:', error);
        results.success = false;
        results.errors.push({
            error: errorMessage(error)
        });
        return results;
    }
}

/**
 * Verifica disponibilidade de estoque para um pedido
 * 
 * @param items - Array de itens [{productId, quantity}]
 */
export async function checkStockAvailability(items: StockItem[]): Promise<StockAvailability> {
    const results: StockAvailability = {
        available: true,
        items: []
    };

    try {
        for (const item of items) {
            const productRef = doc(db, 'products', item.productId);
            const productDoc = await getDoc(productRef);

            if (!productDoc.exists()) {
                results.available = false;
                results.items.push({
                    productId: item.productId,
                    available: false,
                    reason: 'Produto não encontrado'
                });
                continue;
            }

            const product = productDoc.data() as Omit<Product, 'id'>;
            const currentStock = product.stock || 0;
            const isAvailable = currentStock >= item.quantity;

            if (!isAvailable) {
                results.available = false;
            }

            results.items.push({
                productId: item.productId,
                productName: product.name,
                requested: item.quantity,
                available: isAvailable,
                currentStock: currentStock
            });
        }

        return results;
    } catch (error) {
        console.error('Erro ao verificar disponibilidade:', error);
        throw error;
    }
}
