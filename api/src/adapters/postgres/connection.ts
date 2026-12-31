/**
 * Conexao com o Postgres — unico ponto do projeto que abre socket para o banco.
 *
 * Regras inegociaveis implementadas aqui (AGENTS.md 3.5):
 *
 * 1. Conexao pelo Supavisor em TRANSACTION MODE (a porta e validada em
 *    `config.ts`, no arranque). Nunca conexao direta.
 * 2. `prepare: false` — em transaction mode a conexao nao e nossa entre
 *    transacoes, entao prepared statements NOMEADOS quebram de forma
 *    intermitente. Esta linha e a traducao em codigo da regra.
 * 3. Nada que dependa de estado de sessao no Postgres: sem `SET` de sessao, sem
 *    advisory lock de sessao, sem `LISTEN/NOTIFY`. Se alguem precisar disso,
 *    para e volta ao CTO — nao e limitacao de biblioteca, e da topologia.
 */

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import * as schema from '../../db/schema.js';

export type Database = ReturnType<typeof createDatabase>['db'];
export type SqlClient = ReturnType<typeof createSqlClient>;

export interface DatabaseOptions {
  readonly databaseUrl: string;
  readonly poolMax: number;
}

export function createSqlClient(options: DatabaseOptions): postgres.Sql {
  return postgres(options.databaseUrl, {
    max: options.poolMax,

    // OBRIGATORIO em transaction mode — ver regra 2 acima.
    prepare: false,

    // Em transaction mode o pooler reaproveita a conexao agressivamente;
    // conexao ociosa segurada por nos e conexao desperdicada no pooler.
    idle_timeout: 20,
    max_lifetime: 60 * 30,
    connect_timeout: 10,

    // Silencia avisos do servidor no stdout: o log da aplicacao e o do Fastify.
    onnotice: () => undefined,
  });
}

export function createDatabase(options: DatabaseOptions): {
  db: ReturnType<typeof drizzle<typeof schema>>;
  sql: postgres.Sql;
  close: () => Promise<void>;
} {
  const sql = createSqlClient(options);
  const db = drizzle(sql, { schema });

  return {
    db,
    sql,
    close: async () => {
      await sql.end({ timeout: 5 });
    },
  };
}

/**
 * Checagem de conectividade real usada pelo `/api/health`.
 *
 * Executa uma query de verdade: um health check que devolve 200 fixo e pior que
 * nenhum, porque da falsa confianca no deploy.
 */
export async function checkDatabaseConnectivity(sql: postgres.Sql): Promise<boolean> {
  try {
    const rows = await sql`SELECT 1 AS ok`;
    return rows[0]?.['ok'] === 1;
  } catch {
    return false;
  }
}
