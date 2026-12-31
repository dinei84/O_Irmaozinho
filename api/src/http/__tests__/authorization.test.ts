/**
 * O TESTE MAIS IMPORTANTE DESTA OS.
 *
 * Prova, contra Postgres REAL (AGENTS.md 5.3), que o perimetro nega por default:
 * uma rota registrada SEM `config.authorize` e negada, nao liberada.
 *
 * Na arquitetura antiga isto era garantido pela regra default `if false` das
 * Firestore Rules. Aqui e codigo, e sem este teste a garantia seria so uma
 * intencao escrita em comentario.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { eq } from 'drizzle-orm';

import { sessions } from '../../db/schema.js';
import {
  createTestContext,
  insertExpiredSession,
  loginAndGetCookie,
  seedUser,
  truncateAll,
  type TestContext,
} from '../../test/harness.js';
import { AUTENTICADO, SESSION_COOKIE_NAME, SOMENTE_ADMIN, exigeRole } from '../plugins/authorization.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({
    // O rate limit do login e por IP, e `app.inject` usa sempre o mesmo IP: com
    // o default de producao (5/15min) os testes se bloqueariam entre si. O
    // limite em si e provado no seu proprio arquivo, com contexto dedicado.
    env: { LOGIN_RATE_LIMIT_MAX: '1000' },
    registerExtra: (app) => {
      /**
       * A rota do crime: registrada sem nenhuma declaracao de autorizacao.
       * E exatamente o descuido que a arquitetura precisa transformar em falha
       * visivel em vez de porta aberta.
       */
      app.get('/api/_teste/sem-declaracao', async (_request, reply) =>
        reply.send({ vazou: true }),
      );

      // Rotas de controle, com politica declarada, para provar que o middleware
      // nao esta simplesmente negando tudo (o segundo teste de AGENTS.md 5.2).
      app.get(
        '/api/_teste/autenticado',
        { config: { authorize: AUTENTICADO } },
        async (request, reply) => reply.send({ role: request.auth?.role }),
      );

      app.get('/api/_teste/admin', { config: { authorize: SOMENTE_ADMIN } }, async (_r, reply) =>
        reply.send({ ok: true }),
      );

      app.post('/api/_teste/sem-declaracao', async (_request, reply) =>
        reply.send({ vazou: true }),
      );
    },
  });
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

describe('middleware de autorizacao — default NEGAR', () => {
  it('nega rota registrada SEM config.authorize, mesmo anonima (GET)', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/_teste/sem-declaracao' });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      error: { code: 'FORBIDDEN', message: 'Acesso negado' },
    });
    // O handler nao rodou: o corpo de sucesso nao aparece em lugar nenhum.
    expect(response.body).not.toContain('vazou');
  });

  it('nega rota SEM config.authorize tambem para POST', async () => {
    const response = await ctx.app.inject({ method: 'POST', url: '/api/_teste/sem-declaracao' });

    expect(response.statusCode).toBe(403);
    expect(response.body).not.toContain('vazou');
  });

  it('nega rota SEM config.authorize mesmo com sessao de ADMIN valida', async () => {
    const admin = await seedUser(ctx.db, 'admin');
    const cookie = await loginAndGetCookie(ctx.app, admin.user.email, admin.password);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/sem-declaracao',
      headers: { cookie },
    });

    // Ser admin nao compensa a falta de declaracao: a ausencia e negacao, nao
    // "o que o ator conseguir".
    expect(response.statusCode).toBe(403);
    expect(response.body).not.toContain('vazou');
  });
});

describe('middleware de autorizacao — fluxo legitimo continua funcionando', () => {
  it('libera rota declarada como publica sem sessao', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(200);
  });

  it('libera rota AUTENTICADO para role user', async () => {
    const user = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.user.email, user.password);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/autenticado',
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ role: 'user' });
  });

  it('libera rota SOMENTE_ADMIN para role admin', async () => {
    const admin = await seedUser(ctx.db, 'admin');
    const cookie = await loginAndGetCookie(ctx.app, admin.user.email, admin.password);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/admin',
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
  });
});

describe('middleware de autorizacao — nao autenticado', () => {
  it('rejeita rota AUTENTICADO sem cookie (401)', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/_teste/autenticado' });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Autenticacao necessaria' },
    });
  });

  it('rejeita cookie de sessao inexistente (401)', async () => {
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/autenticado',
      headers: { cookie: `${SESSION_COOKIE_NAME}=token-que-nunca-existiu` },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejeita sessao EXPIRADA (401) — o filtro esta na query, nao na aplicacao', async () => {
    const user = await seedUser(ctx.db, 'user');
    const token = await insertExpiredSession(ctx.db, user.user.id);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/autenticado',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejeita sessao REVOGADA no banco (401) — revogacao e imediata (D-14)', async () => {
    const user = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.user.email, user.password);

    await ctx.db.delete(sessions).where(eq(sessions.userId, user.user.id));

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/autenticado',
      headers: { cookie },
    });

    expect(response.statusCode).toBe(401);
  });
});

describe('middleware de autorizacao — role sem permissao', () => {
  it('rejeita role user em rota SOMENTE_ADMIN (403)', async () => {
    const user = await seedUser(ctx.db, 'user');
    const cookie = await loginAndGetCookie(ctx.app, user.user.email, user.password);

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/admin',
      headers: { cookie },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: { code: 'FORBIDDEN', message: 'Acesso negado' } });
  });

  it('a role vem da TABELA a cada requisicao, nao do token (AGENTS.md 4.3)', async () => {
    const admin = await seedUser(ctx.db, 'admin');
    const cookie = await loginAndGetCookie(ctx.app, admin.user.email, admin.password);

    const antes = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/admin',
      headers: { cookie },
    });
    expect(antes.statusCode).toBe(200);

    // Rebaixa o usuario DEPOIS da sessao ja criada.
    const { users } = await import('../../db/schema.js');
    await ctx.db.update(users).set({ role: 'user' }).where(eq(users.id, admin.user.id));

    const depois = await ctx.app.inject({
      method: 'GET',
      url: '/api/_teste/admin',
      headers: { cookie },
    });

    // Mesma sessao, mesmo cookie — e mesmo assim negado. Se a role viesse de um
    // token assinado, este teste falharia e o rebaixamento so valeria no proximo
    // login.
    expect(depois.statusCode).toBe(403);
  });
});

describe('middleware de autorizacao — rota inexistente', () => {
  it('devolve 404, nao 403: nao ha handler para autorizar', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/nao-existe' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso nao encontrado' },
    });
  });
});

describe('exigeRole()', () => {
  it('recusa lista de roles vazia no arranque', () => {
    // Lista vazia negaria todo mundo parecendo permissiva na leitura.
    expect(() => exigeRole()).toThrow('exigeRole() precisa de ao menos uma role');
  });
});
