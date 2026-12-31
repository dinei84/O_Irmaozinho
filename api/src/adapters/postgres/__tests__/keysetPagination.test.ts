/**
 * Keyset pagination exercitada contra SQL REAL.
 *
 * O helper de envelope nasce nesta OS sem nenhuma listagem de dominio para
 * servir (nenhuma entidade de dominio pode ser criada aqui). Mas testar o
 * envelope so contra array em memoria provaria pouco: o que importa e que o
 * `WHERE (created_at, id) < (cursor)` com `ORDER BY ... DESC` realmente pagina
 * sem pular nem repetir linha. Por isso o teste usa a unica tabela que esta OS
 * legitimamente tem — `sessions`.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { OpaqueSessionTokenGenerator } from '../../crypto/OpaqueSessionTokenGenerator.js';
import { buildPage, encodeCursor, decodeCursor } from '../../../http/pagination.js';
import { sessions } from '../../../db/schema.js';
import { createTestContext, seedUser, truncateAll, type TestContext } from '../../../test/harness.js';
import { SessionRepositoryPg } from '../SessionRepositoryPg.js';

let ctx: TestContext;
let repo: SessionRepositoryPg;

beforeAll(async () => {
  ctx = await createTestContext();
  repo = new SessionRepositoryPg(ctx.db);
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

async function seedSessions(userId: string, quantidade: number): Promise<void> {
  const tokens = new OpaqueSessionTokenGenerator();
  const base = Date.UTC(2026, 0, 1, 12, 0, 0);

  for (let indice = 0; indice < quantidade; indice += 1) {
    const createdAt = new Date(base + indice * 60_000);
    await ctx.db.insert(sessions).values({
      userId,
      tokenHash: tokens.hash(`token-${userId}-${String(indice)}`),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 24 * 3600 * 1000),
    });
  }
}

describe('keyset pagination contra Postgres real', () => {
  it('pagina a colecao inteira sem pular nem repetir linha', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    await seedSessions(user.id, 25);

    const limit = 10;
    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;

    do {
      const rows = await repo.listByUserKeyset(
        user.id,
        limit,
        cursor === null ? null : decodeCursor(cursor),
      );

      const page = buildPage(rows, limit, (row) =>
        encodeCursor({ createdAt: row.createdAt, id: row.id }),
      );

      vistos.push(...page.data.map((row) => row.id));
      cursor = page.nextCursor;
      paginas += 1;

      expect(paginas).toBeLessThanOrEqual(5); // guarda contra laco infinito
    } while (cursor !== null);

    expect(paginas).toBe(3); // 10 + 10 + 5
    expect(vistos).toHaveLength(25);
    expect(new Set(vistos).size).toBe(25); // nenhuma repetida
  });

  it('entrega em ordem cronologica decrescente', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    await seedSessions(user.id, 5);

    const rows = await repo.listByUserKeyset(user.id, 10, null);
    const datas = rows.map((row) => row.createdAt.getTime());

    expect(datas).toEqual([...datas].sort((a, b) => b - a));
  });

  it('a ultima pagina devolve nextCursor nulo', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    await seedSessions(user.id, 3);

    const rows = await repo.listByUserKeyset(user.id, 10, null);
    const page = buildPage(rows, 10, (row) =>
      encodeCursor({ createdAt: row.createdAt, id: row.id }),
    );

    expect(page.data).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
  });

  it('nao vaza linha de outro usuario', async () => {
    const dono = await seedUser(ctx.db, 'user');
    const outro = await seedUser(ctx.db, 'user');
    await seedSessions(dono.user.id, 3);
    await seedSessions(outro.user.id, 4);

    const rows = await repo.listByUserKeyset(dono.user.id, 50, null);

    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.userId === dono.user.id)).toBe(true);
  });
});

describe('SessionRepositoryPg — limpeza', () => {
  it('deleteExpired remove so as vencidas', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    const tokens = new OpaqueSessionTokenGenerator();
    const agora = Date.now();

    await ctx.db.insert(sessions).values({
      userId: user.id,
      tokenHash: tokens.hash('vencida'),
      createdAt: new Date(agora - 48 * 3600 * 1000),
      expiresAt: new Date(agora - 24 * 3600 * 1000),
    });
    await ctx.db.insert(sessions).values({
      userId: user.id,
      tokenHash: tokens.hash('valida'),
      createdAt: new Date(agora - 1000),
      expiresAt: new Date(agora + 24 * 3600 * 1000),
    });

    const removidas = await repo.deleteExpired(new Date());

    expect(removidas).toBe(1);
    const restantes = await repo.listByUserKeyset(user.id, 50, null);
    expect(restantes).toHaveLength(1);
  });

  it('deleteAllForUser derruba todas as sessoes do usuario', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    await seedSessions(user.id, 4);

    expect(await repo.deleteAllForUser(user.id)).toBe(4);
    expect(await repo.listByUserKeyset(user.id, 50, null)).toHaveLength(0);
  });

  it('apagar o usuario cascateia as sessoes (FK ON DELETE CASCADE)', async () => {
    const { user } = await seedUser(ctx.db, 'user');
    await seedSessions(user.id, 3);

    const { users } = await import('../../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    await ctx.db.delete(users).where(eq(users.id, user.id));

    expect(await repo.listByUserKeyset(user.id, 50, null)).toHaveLength(0);
  });
});
