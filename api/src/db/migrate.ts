/**
 * Aplicador de migrations.
 *
 * Roda com o MESMO driver da API (postgres-js + Supavisor em transaction mode),
 * para que nenhuma migration dependa de recurso de conexao que a aplicacao nao
 * tem. Chamado pelo CI e, em producao, como passo de deploy — nunca de dentro do
 * processo que atende requisicao.
 */

import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createDatabase } from '../adapters/postgres/connection.js';
import { loadConfig } from '../config.js';

const MIGRATIONS_FOLDER = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, close } = createDatabase({ databaseUrl, poolMax: 1 });

  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await close();
  }
}

// Executado diretamente (`npm run db:migrate`), nao quando importado por teste.
const executadoDiretamente =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('migrate.ts') || process.argv[1].endsWith('migrate.js'));

if (executadoDiretamente) {
  const config = loadConfig();
  runMigrations(config.DATABASE_URL)
    .then(() => {
      console.log('Migrations aplicadas.');
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error('Falha ao aplicar migrations:', error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
