/**
 * Rotas de autenticacao — integracao contra Postgres REAL.
 *
 * Cobre o que AGENTS.md 5.2 exige por rota: happy path, nao autenticado, dado
 * invalido — e, no caso do logout, a prova de que a invalidacao acontece NO
 * BANCO e nao so no cookie.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { eq } from 'drizzle-orm';

import { sessions } from '../../db/schema.js';
import {
  createTestContext,
  loginAndGetCookie,
  seedUser,
  truncateAll,
  type TestContext,
} from '../../test/harness.js';
import { SESSION_COOKIE_NAME } from '../plugins/authorization.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '1000' } });
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

describe('POST /api/auth/login', () => {
  it('autentica e devolve cookie de sessao httpOnly + Secure + SameSite=Lax', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: user.email, password },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      user: {
        id: user.id,
        email: user.email,
        role: 'user',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });

    const setCookie = response.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(raw).toBeDefined();
    expect(raw).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('Secure');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain('Path=/');
  });

  it('nunca devolve o hash da senha no corpo', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: user.email, password },
    });

    expect(response.body).not.toContain('argon2');
    expect(response.body).not.toContain('passwordHash');
    expect(response.body).not.toContain('password_hash');
  });

  it('persiste a sessao no banco guardando o HASH do token, nunca o token', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.email, password);
    const token = cookie.split('=')[1] ?? '';

    const rows = await ctx.db.select().from(sessions).where(eq(sessions.userId, user.id));

    expect(rows).toHaveLength(1);
    expect(token.length).toBeGreaterThan(20);
    expect(rows[0]?.tokenHash).not.toBe(token);
    // SHA-256 em hex.
    expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejeita senha errada com 401 e mensagem generica', async () => {
    const { user } = await seedUser(ctx.db, 'user');

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: user.email, password: 'senha-errada-mas-longa-123' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: { code: 'CREDENCIAIS_INVALIDAS', message: 'E-mail ou senha invalidos' },
    });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('devolve a MESMA resposta para e-mail inexistente (sem enumeracao de usuarios)', async () => {
    const { user } = await seedUser(ctx.db, 'user');

    const senhaErrada = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: user.email, password: 'senha-errada-mas-longa-123' },
    });

    const inexistente = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ninguem@exemplo.test', password: 'senha-errada-mas-longa-123' },
    });

    expect(inexistente.statusCode).toBe(senhaErrada.statusCode);
    expect(inexistente.json()).toEqual(senhaErrada.json());
  });

  it('rejeita corpo invalido com 400 e detalhes do NOSSO schema', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nao-e-email', password: '' },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: { code: string; details: unknown[] } }>();
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.details.length).toBeGreaterThan(0);
  });

  it('aceita e-mail com caixa e espacos, normalizando (e-mail de primeira classe)', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: `  ${user.email.toUpperCase()}  `, password },
    });

    expect(response.statusCode).toBe(200);
  });
});

describe('POST /api/auth/logout', () => {
  it('invalida a sessao NO BANCO, nao so o cookie', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.email, password);

    const antes = await ctx.db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(antes).toHaveLength(1);

    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });

    expect(response.statusCode).toBe(204);

    const depois = await ctx.db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(depois).toHaveLength(0);

    // E o token antigo nao autentica mais nada.
    const reuso = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(reuso.statusCode).toBe(401);
  });

  it('rejeita logout sem sessao (401) — a rota exige autenticacao', async () => {
    const response = await ctx.app.inject({ method: 'POST', url: '/api/auth/logout' });

    expect(response.statusCode).toBe(401);
  });
});

describe('GET /api/auth/me', () => {
  it('devolve o usuario da sessao', async () => {
    const { user, password } = await seedUser(ctx.db, 'admin');
    const cookie = await loginAndGetCookie(ctx.app, user.email, password);

    const response = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ user: { id: string; email: string; role: string } }>();
    expect(body.user.id).toBe(user.id);
    expect(body.user.email).toBe(user.email);
    expect(body.user.role).toBe('admin');
  });

  it('nao vaza o hash da senha', async () => {
    const { user, password } = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.email, password);

    const response = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });

    expect(response.body).not.toContain('argon2');
    expect(response.body).not.toContain('passwordHash');
  });

  it('rejeita sem sessao (401)', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/auth/me' });

    expect(response.statusCode).toBe(401);
  });
});
