/**
 * Setup global dos testes de integracao.
 *
 * Os testes rodam contra POSTGRES REAL — nunca contra mock de banco
 * (AGENTS.md 5.3). Mock de banco em teste de autorizacao prova que o mock
 * concorda com o codigo, nao que a autorizacao funciona.
 *
 * Como subir o banco local (porta do pooler, pelo mesmo motivo de AGENTS.md 3.5
 * valer em todo ambiente — ver `api/README.md`):
 *
 *   docker run --rm -d --name oi-api-test-db \
 *     -e POSTGRES_PASSWORD=postgres -e PGPORT=6543 -p 6543:6543 postgres:16-alpine
 */

import { runMigrations } from '../db/migrate.js';

export default async function setup(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];

  if (databaseUrl === undefined || databaseUrl === '') {
    throw new Error(
      'DATABASE_URL nao definida. Os testes de integracao exigem Postgres real ' +
        '(AGENTS.md 5.3). Veja api/README.md para subir o container.',
    );
  }

  await runMigrations(databaseUrl);
}
