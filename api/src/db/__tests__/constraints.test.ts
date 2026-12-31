/**
 * Constraints do banco — a ultima linha de defesa (AGENTS.md 3.3).
 *
 * As tres camadas (migration, constraint, validacao na API) sao obrigatorias e
 * nao se substituem. Estes testes provam a do meio: mesmo que a API erre, o
 * banco recusa dado sem sentido.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';

import { sessions, users } from '../schema.js';
import { createTestContext, seedUser, truncateAll, type TestContext } from '../../test/harness.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

describe('users', () => {
  it('recusa e-mail duplicado (UNIQUE)', async () => {
    await ctx.db.insert(users).values({ email: 'dup@exemplo.test', passwordHash: 'x' });

    await expect(
      ctx.db.insert(users).values({ email: 'dup@exemplo.test', passwordHash: 'y' }),
    ).rejects.toThrow();
  });

  it('recusa e-mail nao normalizado (CHECK)', async () => {
    await expect(
      ctx.db.insert(users).values({ email: 'MAIUSCULA@exemplo.test', passwordHash: 'x' }),
    ).rejects.toThrow();

    await expect(
      ctx.db.insert(users).values({ email: ' espaco@exemplo.test ', passwordHash: 'x' }),
    ).rejects.toThrow();
  });

  it('recusa e-mail sem formato de e-mail (CHECK)', async () => {
    await expect(
      ctx.db.insert(users).values({ email: 'sem-arroba', passwordHash: 'x' }),
    ).rejects.toThrow();
  });

  it('recusa password_hash vazio (CHECK)', async () => {
    await expect(
      ctx.db.insert(users).values({ email: 'vazio@exemplo.test', passwordHash: '' }),
    ).rejects.toThrow();
  });

  it('recusa role fora do enum do Postgres (D-15)', async () => {
    await expect(
      ctx.db.execute(
        sql`INSERT INTO users (email, password_hash, role) VALUES ('enum@exemplo.test', 'x', 'superadmin')`,
      ),
    ).rejects.toThrow();
  });

  it('aplica o default de role como a de menor privilegio', async () => {
    const rows = await ctx.db
      .insert(users)
      .values({ email: 'default@exemplo.test', passwordHash: 'x' })
      .returning();

    expect(rows[0]?.role).toBe('user');
  });
});

describe('sessions', () => {
  it('recusa sessao de usuario inexistente (FOREIGN KEY)', async () => {
    await expect(
      ctx.db.insert(sessions).values({
        userId: '3f1b9d2a-0000-4000-8000-00000000dead',
        tokenHash: 'abc',
        expiresAt: new Date(Date.now() + 3600_000),
      }),
    ).rejects.toThrow();
  });

  it('recusa token_hash duplicado (UNIQUE)', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    const valores = {
      userId: user.id,
      tokenHash: 'mesmo-hash',
      expiresAt: new Date(Date.now() + 3600_000),
    };

    await ctx.db.insert(sessions).values(valores);
    await expect(ctx.db.insert(sessions).values(valores)).rejects.toThrow();
  });

  it('recusa expiracao anterior a criacao (CHECK)', async () => {
    const { user } = await seedUser(ctx.db, 'user');

    await expect(
      ctx.db.insert(sessions).values({
        userId: user.id,
        tokenHash: 'invertida',
        createdAt: new Date(Date.now()),
        expiresAt: new Date(Date.now() - 3600_000),
      }),
    ).rejects.toThrow();
  });
});
