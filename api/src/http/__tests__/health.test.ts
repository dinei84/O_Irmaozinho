/**
 * GET /api/health — publico, e precisa CHECAR o banco de verdade.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestContext, type TestContext } from '../../test/harness.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

describe('GET /api/health', () => {
  it('responde 200 com o banco acessivel, sem exigir sessao', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'up' });
  });

  it('nao expoe detalhe de infraestrutura no corpo', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.body).not.toContain('postgres');
    expect(response.body).not.toContain('6543');
    expect(response.body).not.toContain('127.0.0.1');
  });

  it('responde 503 quando o banco NAO responde — nao 200 fixo', async () => {
    // Aponta para um banco que nao existe: prova que o endpoint realmente
    // consulta, em vez de devolver 200 constante. Um health check que nao checa
    // nada e pior que nenhum.
    const quebrado = await createTestContext({
      env: { DATABASE_URL: 'postgresql://ninguem:nada@127.0.0.1:6543/banco_que_nao_existe' },
    });

    try {
      const response = await quebrado.app.inject({ method: 'GET', url: '/api/health' });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ status: 'degraded', database: 'down' });
      // Nem no caminho de erro vaza mensagem do driver.
      expect(response.body).not.toContain('does not exist');
      expect(response.body).not.toContain('password');
    } finally {
      await quebrado.close();
    }
  });
});
