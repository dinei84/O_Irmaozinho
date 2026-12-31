import { defineConfig } from 'drizzle-kit';

/**
 * Configuracao do drizzle-kit — usada apenas para GERAR migrations em
 * desenvolvimento (`npm run db:generate`). A aplicacao das migrations em
 * runtime/CI e feita por `src/db/migrate.ts`, com o mesmo driver da API.
 */
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  strict: true,
  verbose: true,
});
