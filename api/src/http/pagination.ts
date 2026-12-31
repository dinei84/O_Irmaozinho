/**
 * Paginacao no limite HTTP (AGENTS.md 3.4).
 *
 * Nenhuma listagem existe ainda nesta OS — o helper nasce antes do primeiro
 * endpoint de proposito: mudar o formato do envelope depois e breaking change em
 * todo consumidor, e o SPA nao tera como ser corrigido "so um pouco".
 *
 * CONTRATO, valido para toda rota de listagem da API:
 *
 *   Requisicao:   GET /api/<recurso>?limit=20&cursor=<opaco>
 *   Resposta 200: { "data": [ ...itens... ], "nextCursor": "<opaco>" | null }
 *
 *   - `data` e SEMPRE um array dentro do envelope, nunca um array cru no corpo.
 *   - `nextCursor` nulo significa "acabou". Nao ha `total`, nao ha `page`:
 *     keyset pagination nao sabe o total e nao precisa saber.
 *   - `cursor` e OPACO para o cliente. Ele devolve o que recebeu, sem interpretar.
 *   - `limit` invalido, acima do teto ou nao numerico e rejeitado com 400 pela
 *     validacao, nunca silenciosamente corrigido.
 */

import { z } from 'zod';

import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  type KeysetCursor,
  type PageQuery,
} from '../domain/pagination.js';
import { DomainError } from '../domain/errors.js';

export { buildPage, type Page } from '../domain/pagination.js';

/**
 * Codifica o cursor em base64url.
 *
 * Opaco por decisao, nao por obscuridade: o cliente que nao consegue ler o
 * cursor tambem nao consegue depender do seu formato, e trocar o criterio de
 * ordenacao depois deixa de ser breaking change.
 */
export function encodeCursor(cursor: KeysetCursor): string {
  const payload = JSON.stringify({ c: cursor.createdAt.toISOString(), i: cursor.id });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

const cursorPayloadSchema = z.object({
  c: z.iso.datetime({ offset: true }),
  i: z.uuid(),
});

export function decodeCursor(raw: string): KeysetCursor {
  let parsed: unknown;

  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new DomainError('INVALID_INPUT', 'Cursor invalido');
  }

  const result = cursorPayloadSchema.safeParse(parsed);
  if (!result.success) {
    throw new DomainError('INVALID_INPUT', 'Cursor invalido');
  }

  return { createdAt: new Date(result.data.c), id: result.data.i };
}

/** Schema de querystring compartilhado por toda rota de listagem. */
export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
  cursor: z.string().min(1).optional(),
});

export type PageQueryInput = z.input<typeof pageQuerySchema>;

/** Converte a querystring validada no que o repositorio recebe. */
export function toPageQuery(query: unknown): PageQuery {
  const parsed = pageQuerySchema.parse(query);

  return {
    limit: parsed.limit,
    cursor: parsed.cursor === undefined ? null : decodeCursor(parsed.cursor),
  };
}

export { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from '../domain/pagination.js';
