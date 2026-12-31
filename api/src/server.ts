/**
 * Entrypoint da API.
 *
 * Responsabilidade unica: carregar configuracao, abrir o banco, subir o Fastify
 * e desligar com ordem. Nenhuma regra de negocio aqui.
 */

import { createDatabase } from './adapters/postgres/connection.js';
import { loadConfig } from './config.js';
import { buildApp } from './http/app.js';

async function main(): Promise<void> {
  // Falha aqui, no arranque, se a configuracao estiver errada — inclusive se a
  // DATABASE_URL nao apontar para o Supavisor em transaction mode.
  const config = loadConfig();

  const { db, sql, close } = createDatabase({
    databaseUrl: config.DATABASE_URL,
    poolMax: config.DATABASE_POOL_MAX,
  });

  const app = await buildApp({ config, db, sql });

  const encerrar = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'encerrando');
    try {
      await app.close();
      await close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'falha ao encerrar');
      process.exit(1);
    }
  };

  // Cloud Run manda SIGTERM antes de recolher a instancia.
  process.on('SIGTERM', () => void encerrar('SIGTERM'));
  process.on('SIGINT', () => void encerrar('SIGINT'));

  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((error: unknown) => {
  // Sem logger ainda: o processo nao chegou a subir.
  console.error('Falha no arranque da API:', error instanceof Error ? error.message : error);
  process.exit(1);
});
