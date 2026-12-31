/**
 * Handler unico de erro — prova que nada do banco vaza para o cliente.
 *
 * AGENTS.md 3.2: nunca vazar mensagem do banco, stack trace ou nome de tabela.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DomainError } from '../../domain/errors.js';
import { createTestContext, type TestContext } from '../../test/harness.js';
import { PUBLICO } from '../plugins/authorization.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({
    registerExtra: (app) => {
      // Rota que estoura um erro REAL do Postgres (tabela inexistente).
      app.get('/api/_teste/erro-de-banco', { config: { authorize: PUBLICO } }, async () => {
        const { sql } = await import('drizzle-orm');
        await ctx.db.execute(sql`SELECT * FROM tabela_secreta_que_nao_existe`);
        return { nunca: true };
      });

      app.get('/api/_teste/erro-generico', { config: { authorize: PUBLICO } }, () => {
        throw new Error('detalhe interno com /caminho/secreto e senha=123');
      });

      app.get('/api/_teste/erro-de-dominio', { config: { authorize: PUBLICO } }, () => {
        throw new DomainError('CONFLICT', 'ISBN ja cadastrado');
      });
    },
  });
});

afterAll(async () => {
  await ctx.close();
});

describe('handler unico de erro', () => {
  it('erro do Postgres vira 500 generico, sem nome de tabela nem SQL', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/_teste/erro-de-banco' });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: 'INTERNAL', message: 'Erro interno. Tente novamente.' },
    });
    expect(response.body).not.toContain('tabela_secreta_que_nao_existe');
    expect(response.body).not.toContain('relation');
    expect(response.body).not.toContain('SELECT');
    expect(response.body).not.toContain('42P01');
  });

  it('erro inesperado vira 500 generico, sem a mensagem original', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/_teste/erro-generico' });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('caminho/secreto');
    expect(response.body).not.toContain('senha=123');
    expect(response.body).not.toContain('at Object');
  });

  it('erro de DOMINIO vira o status mapeado, com o codigo tipado', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/_teste/erro-de-dominio' });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: { code: 'CONFLICT', message: 'ISBN ja cadastrado' },
    });
  });
});
