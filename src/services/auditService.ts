import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

export const AUDIT_ACTIONS = {
    ARTICLE_CREATED: 'article_created',
    ARTICLE_UPDATED: 'article_updated',
    ARTICLE_DELETED: 'article_deleted',
    PRODUCT_CREATED: 'product_created',
    PRODUCT_UPDATED: 'product_updated',
    PRODUCT_DELETED: 'product_deleted',
    SUPPLIER_CREATED: 'supplier_created',
    SUPPLIER_UPDATED: 'supplier_updated',
    SUPPLIER_DELETED: 'supplier_deleted',
    USER_ROLE_CHANGED: 'user_role_changed',
    LIKE_CREATED: 'like_created',
    LIKE_REMOVED: 'like_removed',
    COMMENT_CREATED: 'comment_created',
    COMMENT_UPDATED: 'comment_updated',
    COMMENT_DELETED: 'comment_deleted'
} as const;

/** Valores possiveis de `AUDIT_ACTIONS`. */
export type AuditAction = typeof AUDIT_ACTIONS[keyof typeof AUDIT_ACTIONS];

/** Metadado livre anexado ao log. O shape varia por chamador. */
export type AuditMetadata = Record<string, unknown>;

export async function logArticleAction(
    action: AuditAction | string,
    userId: string,
    targetId: string,
    metadata: AuditMetadata = {}
): Promise<void> {
    try {
        await addDoc(collection(db, 'audit_logs'), {
            action,
            userId,
            targetId,
            targetType: 'article',
            metadata,
            timestamp: serverTimestamp(),
            userAgent: navigator.userAgent,
            url: window.location.href
        });
    } catch (error) {
        console.error('Erro ao registrar log de auditoria:', error);
    }
}

export async function logProductAction(
    action: AuditAction | string,
    userId: string,
    targetId: string,
    metadata: AuditMetadata = {}
): Promise<void> {
    try {
        await addDoc(collection(db, 'audit_logs'), {
            action,
            userId,
            targetId,
            targetType: 'product',
            metadata,
            timestamp: serverTimestamp(),
            userAgent: navigator.userAgent,
            url: window.location.href
        });
    } catch (error) {
        console.error('Erro ao registrar log de auditoria:', error);
    }
}

export async function logSupplierAction(
    action: AuditAction | string,
    userId: string,
    targetId: string,
    metadata: AuditMetadata = {}
): Promise<void> {
    try {
        await addDoc(collection(db, 'audit_logs'), {
            action,
            userId,
            targetId,
            targetType: 'supplier',
            metadata,
            timestamp: serverTimestamp(),
            userAgent: navigator.userAgent,
            url: window.location.href
        });
    } catch (error) {
        console.error('Erro ao registrar log de auditoria:', error);
    }
}

