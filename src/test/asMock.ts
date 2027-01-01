import type { Mock } from 'vitest';

/**
 * Devolve uma funcao mockada por `vi.mock` como `Mock`, sem amarrar os
 * argumentos do mock a assinatura real do modulo.
 *
 * Existe por causa da OS_REFACTOR_002: em JavaScript os testes chamavam
 * `getDoc.mockResolvedValue({ ... })` direto no import, porque `vi.mock`
 * substitui o modulo em runtime. Em TypeScript o import continua tipado com a
 * assinatura verdadeira, que nao tem `.mockResolvedValue`. `vi.mocked()` nao
 * resolve: ele preserva a assinatura, e os mocks destes testes sao objetos
 * parciais de proposito (um "DocumentSnapshot" com so `exists` e `data`).
 *
 * Nao muda nenhum teste: e cast de tipo, sem efeito em runtime.
 */
export function asMock(fn: unknown): Mock {
    return fn as Mock;
}
