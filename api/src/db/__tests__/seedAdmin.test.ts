/**
 * Seed do administrador — credenciais SO por variavel de ambiente.
 *
 * AGENTS.md 6.2: senha jamais no repositorio, no log do CI ou no relatorio.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UserRepositoryPg } from '../../adapters/postgres/UserRepositoryPg.js';
import { Argon2PasswordHasher } from '../../adapters/crypto/Argon2PasswordHasher.js';
import { createTestContext, testDatabaseUrl, truncateAll, type TestContext } from '../../test/harness.js';
import { seedAdmin } from '../seedAdmin.js';

let ctx: TestContext;

const ENV_VALIDO = {
  ADMIN_EMAIL: 'admin@exemplo.test',
  ADMIN_PASSWORD: 'senha-de-teste-bem-longa-123',
};

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

afterEach(async () => {
  await truncateAll(ctx.db);
});

describe('seedAdmin', () => {
  it('cria o admin a partir das variaveis de ambiente', async () => {
    const result = await seedAdmin(testDatabaseUrl(), ENV_VALIDO);

    expect(result).toEqual({ email: 'admin@exemplo.test', created: true });

    const repo = new UserRepositoryPg(ctx.db);
    const criado = await repo.findByEmailWithCredential('admin@exemplo.test');

    expect(criado?.role).toBe('admin');
    expect(criado?.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('guarda o hash, nunca a senha em claro', async () => {
    await seedAdmin(testDatabaseUrl(), ENV_VALIDO);

    const repo = new UserRepositoryPg(ctx.db);
    const criado = await repo.findByEmailWithCredential('admin@exemplo.test');

    expect(criado?.passwordHash).not.toContain(ENV_VALIDO.ADMIN_PASSWORD);

    const hasher = new Argon2PasswordHasher();
    await expect(
      hasher.verify(criado?.passwordHash ?? '', ENV_VALIDO.ADMIN_PASSWORD),
    ).resolves.toBe(true);
  });

  it('e idempotente: rodar duas vezes nao cria dois admins', async () => {
    const primeira = await seedAdmin(testDatabaseUrl(), ENV_VALIDO);
    const segunda = await seedAdmin(testDatabaseUrl(), ENV_VALIDO);

    expect(primeira.created).toBe(true);
    expect(segunda.created).toBe(false);

    const { users } = await import('../schema.js');
    const todos = await ctx.db.select().from(users);
    expect(todos).toHaveLength(1);
  });

  it('normaliza o e-mail recebido', async () => {
    const result = await seedAdmin(testDatabaseUrl(), {
      ...ENV_VALIDO,
      ADMIN_EMAIL: 'ADMIN@Exemplo.TEST',
    });

    expect(result.email).toBe('admin@exemplo.test');
  });

  it('falha sem ADMIN_EMAIL/ADMIN_PASSWORD, citando so os NOMES das variaveis', async () => {
    await expect(seedAdmin(testDatabaseUrl(), {})).rejects.toThrow(
      /ADMIN_EMAIL e ADMIN_PASSWORD/,
    );
  });

  it('recusa senha fraca e nao repete a senha na mensagem de erro', async () => {
    const senhaFraca = 'curta';

    await expect(
      seedAdmin(testDatabaseUrl(), { ...ENV_VALIDO, ADMIN_PASSWORD: senhaFraca }),
    ).rejects.toThrow(/ADMIN_PASSWORD/);

    // A mensagem nao pode ecoar o valor recebido.
    await seedAdmin(testDatabaseUrl(), { ...ENV_VALIDO, ADMIN_PASSWORD: senhaFraca }).catch(
      (error: unknown) => {
        expect(error instanceof Error ? error.message : '').not.toContain(senhaFraca);
      },
    );
  });
});
