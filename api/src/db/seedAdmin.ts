/**
 * Seed do usuario administrador.
 *
 * Credenciais vem de VARIAVEL DE AMBIENTE (`ADMIN_EMAIL`, `ADMIN_PASSWORD`),
 * nunca de valor hardcoded (AGENTS.md 6.2). Em producao elas vem do GCP Secret
 * Manager; localmente, de um `.env` que esta no `.gitignore`.
 *
 * O script NAO imprime a senha, nem em caso de erro, nem em log de sucesso —
 * nem no CI, nem no relatorio de execucao.
 *
 * Idempotente: rodar duas vezes nao cria dois admins. Se o e-mail ja existe, a
 * credencial e a role sao atualizadas. E o comportamento util para "esqueci a
 * senha do admin" num projeto de um usuario so.
 */

import { z } from 'zod';

import { UserRepositoryPg } from '../adapters/postgres/UserRepositoryPg.js';
import { Argon2PasswordHasher } from '../adapters/crypto/Argon2PasswordHasher.js';
import { createDatabase } from '../adapters/postgres/connection.js';
import { loadConfig } from '../config.js';
import { normalizeEmail } from '../domain/auth/User.js';
import { senhaForteSchema } from '../http/schemas/auth.js';

const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.email({ error: 'ADMIN_EMAIL precisa ser um e-mail valido' }).max(254),
  ADMIN_PASSWORD: senhaForteSchema,
});

export interface SeedResult {
  readonly email: string;
  readonly created: boolean;
}

export async function seedAdmin(
  databaseUrl: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SeedResult> {
  const parsed = seedEnvSchema.safeParse(env);

  if (!parsed.success) {
    // So os NOMES das variaveis e a regra violada — nunca o valor.
    const detalhes = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Seed do admin precisa de ADMIN_EMAIL e ADMIN_PASSWORD — ${detalhes}`);
  }

  const email = normalizeEmail(parsed.data.ADMIN_EMAIL);
  const { db, close } = createDatabase({ databaseUrl, poolMax: 1 });

  try {
    const users = new UserRepositoryPg(db);
    const hasher = new Argon2PasswordHasher();
    const passwordHash = await hasher.hash(parsed.data.ADMIN_PASSWORD);

    const existente = await users.findByEmailWithCredential(email);

    if (existente === null) {
      await users.create({ email, passwordHash, role: 'admin' });
      return { email, created: true };
    }

    await users.updateCredentialAndRole(existente.id, passwordHash, 'admin');
    return { email, created: false };
  } finally {
    await close();
  }
}

const executadoDiretamente =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('seedAdmin.ts') || process.argv[1].endsWith('seedAdmin.js'));

if (executadoDiretamente) {
  const config = loadConfig();
  seedAdmin(config.DATABASE_URL)
    .then((result) => {
      console.log(
        result.created
          ? `Admin criado: ${result.email}`
          : `Admin ja existia; credencial e role atualizadas: ${result.email}`,
      );
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error('Falha no seed do admin:', error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
