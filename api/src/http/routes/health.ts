/**
 * GET /api/health — publico (declarado).
 *
 * Verifica a CONECTIVIDADE REAL com o banco, nao devolve 200 fixo: um health
 * check que nao checa nada e pior que nenhum, porque da falsa confianca no
 * deploy. 503 quando o banco nao responde e o que faz o Cloud Run tirar a
 * instancia do rodizio.
 */

import type { FastifyInstance } from 'fastify';
import type { Sql } from 'postgres';

import { checkDatabaseConnectivity } from '../../adapters/postgres/connection.js';
import { PUBLICO } from '../plugins/authorization.js';

export function registerHealthRoutes(app: FastifyInstance, sql: Sql): void {
  app.get('/api/health', { config: { authorize: PUBLICO } }, async (_request, reply) => {
    const databaseUp = await checkDatabaseConnectivity(sql);

    // Nenhum detalhe de infraestrutura no corpo: nem host, nem versao, nem
    // mensagem de driver. So o suficiente para um monitor decidir.
    return reply.status(databaseUp ? 200 : 503).send({
      status: databaseUp ? 'ok' : 'degraded',
      database: databaseUp ? 'up' : 'down',
    });
  });
}
