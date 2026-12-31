/**
 * Envelope de paginacao — contrato que nasce antes do primeiro endpoint.
 *
 * Mudar o formato depois e breaking change em todo consumidor (AGENTS.md 3.4).
 */

import { describe, expect, it } from 'vitest';

import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, buildPage } from '../pagination.js';
import {
  decodeCursor,
  encodeCursor,
  pageQuerySchema,
  toPageQuery,
} from '../../http/pagination.js';

interface Linha {
  readonly id: string;
  readonly createdAt: Date;
}

function linhas(quantidade: number): Linha[] {
  return Array.from({ length: quantidade }, (_, indice) => ({
    id: `0000000${String(indice)}-0000-4000-8000-000000000000`.slice(-36),
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, quantidade - indice)),
  }));
}

describe('buildPage', () => {
  it('devolve envelope com data e nextCursor, nunca array cru', () => {
    const page = buildPage(linhas(3), 10, (linha) => linha.id);

    expect(page).toHaveProperty('data');
    expect(page).toHaveProperty('nextCursor');
    expect(Array.isArray(page.data)).toBe(true);
  });

  it('nextCursor nulo quando a pagina acabou', () => {
    const page = buildPage(linhas(3), 10, (linha) => linha.id);

    expect(page.data).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
  });

  it('descarta a linha extra e devolve cursor quando ha proxima pagina', () => {
    // O repositorio le `limit + 1`: a linha extra e o sinal de "tem mais".
    const todas = linhas(11);
    const page = buildPage(todas, 10, (linha) => linha.id);

    expect(page.data).toHaveLength(10);
    expect(page.nextCursor).toBe(todas[9]?.id);
    // A 11a linha NUNCA chega ao cliente.
    expect(page.data).not.toContain(todas[10]);
  });

  it('lida com pagina vazia', () => {
    const page = buildPage([], 10, (linha: Linha) => linha.id);

    expect(page.data).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });
});

describe('cursor opaco', () => {
  it('ida e volta preserva createdAt e id', () => {
    const cursor = {
      createdAt: new Date('2026-07-22T13:45:12.345Z'),
      id: '3f1b9d2a-0000-4000-8000-000000000001',
    };

    const decodificado = decodeCursor(encodeCursor(cursor));

    expect(decodificado.id).toBe(cursor.id);
    expect(decodificado.createdAt.toISOString()).toBe(cursor.createdAt.toISOString());
  });

  it('e opaco: nao expoe o criterio de ordenacao ao cliente', () => {
    const codificado = encodeCursor({
      createdAt: new Date('2026-07-22T13:45:12.345Z'),
      id: '3f1b9d2a-0000-4000-8000-000000000001',
    });

    expect(codificado).not.toContain('2026');
    expect(codificado).not.toContain('createdAt');
  });

  it('rejeita cursor adulterado com erro de entrada, nao com 500', () => {
    expect(() => decodeCursor('nao-e-base64-valido!!!')).toThrow('Cursor invalido');
    expect(() => decodeCursor(Buffer.from('{"c":"x","i":"y"}').toString('base64url'))).toThrow(
      'Cursor invalido',
    );
  });
});

describe('pageQuerySchema', () => {
  it('aplica o limit default quando ausente', () => {
    expect(pageQuerySchema.parse({}).limit).toBe(DEFAULT_PAGE_LIMIT);
  });

  it('REJEITA limit acima do teto em vez de corrigir em silencio', () => {
    expect(() => pageQuerySchema.parse({ limit: MAX_PAGE_LIMIT + 1 })).toThrow();
    expect(() => pageQuerySchema.parse({ limit: 100_000 })).toThrow();
  });

  it('rejeita limit nao numerico e limit zero', () => {
    expect(() => pageQuerySchema.parse({ limit: 'muitos' })).toThrow();
    expect(() => pageQuerySchema.parse({ limit: 0 })).toThrow();
  });

  it('toPageQuery converte querystring em PageQuery, com cursor nulo por default', () => {
    const query = toPageQuery({ limit: '5' });

    expect(query).toEqual({ limit: 5, cursor: null });
  });

  it('toPageQuery decodifica o cursor recebido', () => {
    const cursor = encodeCursor({
      createdAt: new Date('2026-07-22T13:45:12.345Z'),
      id: '3f1b9d2a-0000-4000-8000-000000000001',
    });

    const query = toPageQuery({ cursor });

    expect(query.cursor?.id).toBe('3f1b9d2a-0000-4000-8000-000000000001');
  });
});
