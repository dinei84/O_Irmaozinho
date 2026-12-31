/**
 * Envelope de paginacao — tipos puros (AGENTS.md 3.4).
 *
 * Toda rota de listagem devolve `Page<T>`, nunca um array cru: mudar o formato
 * depois e breaking change em todo consumidor. Por isso o envelope nasce aqui,
 * antes do primeiro endpoint de listagem existir.
 *
 * Padrao: keyset pagination. O cursor aponta para o ultimo item ja entregue, e
 * a proxima pagina e `WHERE (created_at, id) < (cursor.createdAt, cursor.id)`
 * em ordem decrescente. LIMIT/OFFSET so onde o salto para pagina arbitraria for
 * requisito real — nao e o caso de nenhuma listagem prevista.
 */

/** Limite default e teto de itens por pagina. O teto e defesa contra `?limit=100000`. */
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

/** Chave do keyset: o par (created_at, id) do ultimo item entregue. */
export interface KeysetCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** O que um repositorio recebe para paginar. */
export interface PageQuery {
  readonly limit: number;
  readonly cursor: KeysetCursor | null;
}

/** O que toda rota de listagem devolve. `nextCursor` nulo significa fim. */
export interface Page<T> {
  readonly data: readonly T[];
  readonly nextCursor: string | null;
}

/**
 * Monta o envelope a partir de `limit + 1` linhas lidas do banco.
 *
 * O repositorio sempre le uma linha a mais do que o pedido: a existencia dessa
 * linha extra e o que diz se ha proxima pagina, sem precisar de um COUNT(*).
 * A linha extra e descartada e nunca chega ao cliente.
 */
export function buildPage<T>(
  rows: readonly T[],
  limit: number,
  toCursor: (row: T) => string,
): Page<T> {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const last = data.at(-1);

  return {
    data,
    nextCursor: hasMore && last !== undefined ? toCursor(last) : null,
  };
}
