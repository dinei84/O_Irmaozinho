/**
 * Tipos compartilhados do SPA.
 *
 * ATENCAO (OS_REFACTOR_002): estes tipos sao DESCARTAVEIS e deliberadamente
 * frouxos. Eles descrevem o que o codigo atual *usa* das colecoes do Firestore,
 * nao o schema do banco — a OS_REFACTOR_002 e uma traducao de linguagem, nao uma
 * modelagem de dominio (item 3 do escopo da OS). As OS 003+ substituem o que for
 * servido pela API por tipos derivados do schema Drizzle; o que sobrar aqui vive
 * ate a Fase 5.
 *
 * Por isso quase todo campo e opcional: o documento vem do Firestore sem
 * garantia de shape, e apertar isso agora exigiria decidir comportamento para
 * campo faltando — exatamente o que a OS proibe.
 */

/**
 * Qualquer coisa que o codigo trate como data vinda do Firestore:
 * `Timestamp` (tem `toDate()`), o shape serializado (`{ seconds }`), ou um
 * `Date` nativo. `dateUtils` aceita os tres.
 */
export interface TimestampLike {
    toDate?: () => Date;
    seconds?: number;
}

export type MaybeTimestamp = TimestampLike | Date | null | undefined;

/** Documento generico do Firestore, ja com o `id` do proprio doc anexado. */
export interface FirestoreDoc {
    id: string;
}

// ---------------------------------------------------------------------------
// content (artigos / cronicas)
// ---------------------------------------------------------------------------

export type ArticleCategory = 'Artigos' | 'Crônicas';

export interface ArticleInput {
    title?: string | null;
    body?: string | null;
    category?: string | null;
    imageUrl?: string | null;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface NormalizedArticle {
    title: string;
    body: string;
    category: string;
    imageUrl?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface Article extends FirestoreDoc {
    title?: string;
    body?: string;
    category?: string;
    imageUrl?: string;
    authorId?: string;
    authorName?: string;
    likesCount?: number;
    commentsCount?: number;
    createdAt?: MaybeTimestamp;
    updatedAt?: MaybeTimestamp;
}

// ---------------------------------------------------------------------------
// products
// ---------------------------------------------------------------------------

export interface ProductInput {
    name?: string | null;
    description?: string | null;
    price?: number | string | null;
    stock?: number | string | null;
    imageUrl?: string | null;
    category?: string | null;
    supplierId?: string | null;
    supplierName?: string | null;
    active?: boolean;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface NormalizedProduct {
    name: string;
    description: string;
    price: number;
    stock: number;
    imageUrl: string;
    category: string;
    supplierId: string;
    supplierName: string;
    active: boolean;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface Product extends FirestoreDoc {
    name?: string;
    description?: string;
    price?: number;
    stock?: number;
    imageUrl?: string;
    category?: string;
    supplierId?: string;
    supplierName?: string;
    active?: boolean;
    createdAt?: MaybeTimestamp;
    updatedAt?: MaybeTimestamp;
}

// ---------------------------------------------------------------------------
// suppliers
// ---------------------------------------------------------------------------

export type SupplierType = 'own' | 'third_party';
export type SupplierOrderMethod = 'direct_sale' | 'email' | 'api';
export type SupplierPaymentMethod = 'none' | 'centralized' | 'split';

export interface BankAccountInput {
    bank?: string | null;
    agency?: string | null;
    account?: string | null;
    accountType?: string | null;
    accountHolder?: string | null;
    taxId?: string | null;
    pixKey?: string | null;
}

export interface BankAccount {
    bank: string;
    agency: string;
    account: string;
    accountType: string;
    accountHolder: string;
    taxId: string;
    pixKey: string | null;
}

export interface SupplierInput {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    type?: string | null;
    isDefault?: boolean;
    orderMethod?: string | null;
    orderEmail?: string | null;
    orderEmailTemplate?: string | null;
    commissionRate?: number | string | null;
    paymentMethod?: string | null;
    bankAccount?: BankAccountInput | null;
    verified?: boolean;
    active?: boolean;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface NormalizedSupplier {
    name: string;
    email: string;
    phone: string;
    type: string;
    isDefault: boolean;
    orderMethod: string;
    orderEmail: string;
    orderEmailTemplate: string;
    commissionRate: number;
    paymentMethod: string;
    bankAccount: BankAccount | null;
    verified: boolean;
    active: boolean;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface Supplier extends FirestoreDoc {
    name?: string;
    email?: string;
    phone?: string;
    type?: string;
    isDefault?: boolean;
    orderMethod?: string;
    orderEmail?: string;
    orderEmailTemplate?: string;
    commissionRate?: number;
    paymentMethod?: string;
    bankAccount?: BankAccount | null;
    verified?: boolean;
    active?: boolean;
    createdAt?: MaybeTimestamp;
    updatedAt?: MaybeTimestamp;
}

// ---------------------------------------------------------------------------
// comments / likes
// ---------------------------------------------------------------------------

export interface Comment extends FirestoreDoc {
    articleId?: string;
    userId?: string;
    userName?: string;
    userAvatar?: string;
    content?: string;
    isDeleted?: boolean;
    parentId?: string | null;
    createdAt?: MaybeTimestamp;
    updatedAt?: MaybeTimestamp;
}

export interface CommentAuthorData {
    displayName?: string | null;
    name?: string | null;
    photoURL?: string | null;
    avatar?: string | null;
}

// ---------------------------------------------------------------------------
// orders (codigo da loja — a Fase 4 reescreve; ver item 4 do escopo da OS)
// ---------------------------------------------------------------------------

export interface OrderItem {
    productId?: string;
    name?: string;
    price?: number;
    quantity?: number;
    imageUrl?: string;
    supplierId?: string;
    supplierName?: string;
    [key: string]: unknown;
}

/** Endereco de entrega, so os campos que a UI le. */
export interface ShippingAddress {
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    [key: string]: unknown;
}

/** Dados do cliente do pedido, so os campos que a UI le. */
export interface OrderCustomer {
    name?: string;
    email?: string;
    phone?: string;
    document?: string;
    [key: string]: unknown;
}

/** Bloco `payment` do pedido, so os campos que a UI le. */
export interface OrderPayment {
    method?: string;
    status?: string;
    gatewayTransactionId?: string | null;
    gatewayPaymentId?: string | null;
    pix?: Record<string, unknown> | null;
    boleto?: Record<string, unknown> | null;
    card?: Record<string, unknown> | null;
    approvedAt?: MaybeTimestamp;
    rejectedAt?: MaybeTimestamp;
    [key: string]: unknown;
}

export interface Order extends FirestoreDoc {
    userId?: string;
    items?: OrderItem[];
    total?: number;
    subtotal?: number;
    shipping?: number;
    shippingCost?: number;
    finalTotal?: number;
    status?: string;
    orderStatus?: string;
    paymentStatus?: string;
    payment?: OrderPayment;
    customer?: OrderCustomer;
    shippingAddress?: ShippingAddress;
    statusHistory?: Array<Record<string, unknown>>;
    tracking?: string | null;
    internalNotes?: string | null;
    createdAt?: MaybeTimestamp;
    updatedAt?: MaybeTimestamp;
    cancelledAt?: MaybeTimestamp;
    shippedAt?: MaybeTimestamp;
    deliveredAt?: MaybeTimestamp;
    [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Resultado padrao dos validadores de `src/lib/validators.ts`
// ---------------------------------------------------------------------------

export interface ValidationResult {
    valid: boolean;
    errors: string[];
}
