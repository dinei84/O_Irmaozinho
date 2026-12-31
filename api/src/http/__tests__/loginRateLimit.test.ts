/**
 * Rate limiting do login (forca bruta).
 *
 * Contexto dedicado, com limite baixo: o limite e por IP e `app.inject` usa
 * sempre o mesmo IP, entao misturar este teste com os demais faria um bloquear o
 * outro.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createTestContext, seedUser, truncateAll, type TestContext } from '../../test/harness.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({
    env: { LOGIN_RATE_LIMIT_MAX: '3', LOGIN_RATE_LIMIT_WINDOW_MINUTES: '15' },
  });
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

describe('POST /api/auth/login — rate limit', () => {
  it('bloqueia com 429 depois do limite de tentativas por janela', async () => {
    const { user } = await seedUser(ctx.db, 'user');

    const tentativa = async () =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: user.email, password: 'senha-errada-mas-longa-123' },
      });

    expect((await tentativa()).statusCode).toBe(401);
    expect((await tentativa()).statusCode).toBe(401);
    expect((await tentativa()).statusCode).toBe(401);

    const bloqueada = await tentativa();
    expect(bloqueada.statusCode).toBe(429);
    expect(bloqueada.json()).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Tentativas demais. Aguarde e tente novamente.' },
    });
  });

  it('nao limita rotas que nao declaram rate limit (global: false)', async () => {
    // 10 chamadas a /api/health nao disparam 429: o limite vale por rota
    // declarada, e so o login declara.
    for (let i = 0; i < 10; i += 1) {
      const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(200);
    }
  });
});
