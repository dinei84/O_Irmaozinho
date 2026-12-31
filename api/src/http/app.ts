/**
 * Composicao da aplicacao (composition root do lado HTTP).
 *
 * E o unico lugar onde adapters concretos sao escolhidos e ligados aos ports.
 * Os use-cases nao sabem qual implementacao receberam — e isso que torna a borda
 * recambiavel (D-11).
 */

import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Sql } from 'postgres';

import { SessionRepositoryPg } from '../adapters/postgres/SessionRepositoryPg.js';
import { UserRepositoryPg } from '../adapters/postgres/UserRepositoryPg.js';
import { Argon2PasswordHasher } from '../adapters/crypto/Argon2PasswordHasher.js';
import { OpaqueSessionTokenGenerator } from '../adapters/crypto/OpaqueSessionTokenGenerator.js';
import type { Database } from '../adapters/postgres/connection.js';
import type { AppConfig } from '../config.js';
import { GetCurrentUser } from '../usecases/auth/GetCurrentUser.js';
import { LoginUser } from '../usecases/auth/LoginUser.js';
import { LogoutUser } from '../usecases/auth/LogoutUser.js';
import { registerErrorHandler } from './errorHandler.js';
import { registerAuthorization } from './plugins/authorization.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerHealthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  readonly config: AppConfig;
  readonly db: Database;
  readonly sql: Sql;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, db, sql } = options;

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: {
        // O token de sessao e a senha nunca entram no log, nem por acidente de
        // serializacao de requisicao.
        paths: ['req.headers.cookie', 'req.headers.authorization', 'req.body.password'],
        remove: true,
      },
    },
    // O SPA e a API ficam na mesma origem, atras do rewrite do Hosting (D-12):
    // o IP do cliente chega em X-Forwarded-For, e o rate limit depende dele.
    trustProxy: true,
  });

  registerErrorHandler(app);

  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, {
    // Default global desligado: o rate limit vale por rota declarada. O login e
    // a unica rota desta OS que o declara.
    global: false,
  });

  // --- Ports -> adapters concretos ------------------------------------------
  const users = new UserRepositoryPg(db);
  const sessions = new SessionRepositoryPg(db);
  const hasher = new Argon2PasswordHasher();
  const tokens = new OpaqueSessionTokenGenerator();

  // --- Perimetro: autenticacao + autorizacao (default NEGAR) -----------------
  registerAuthorization(app, { sessions, tokens });

  // --- Use-cases -------------------------------------------------------------
  const login = new LoginUser(users, sessions, hasher, tokens, config.sessionTtlSeconds);
  const logout = new LogoutUser(sessions, tokens);
  const currentUser = new GetCurrentUser(users);

  // --- Rotas -----------------------------------------------------------------
  registerHealthRoutes(app, sql);
  registerAuthRoutes(app, { login, logout, currentUser, config });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Recurso nao encontrado' } }),
  );

  return app;
}
