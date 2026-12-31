/**
 * Ferramental compartilhado dos testes de integracao.
 *
 * Constroi a aplicacao REAL (mesmo composition root de producao) ligada ao
 * Postgres REAL. Nada aqui substitui adapter por dublê: o que se quer provar e
 * que o perimetro funciona como montado, nao como imaginado.
 */

import type { FastifyInstance } from 'fastify';

import { Argon2PasswordHasher } from '../adapters/crypto/Argon2PasswordHasher.js';
import { OpaqueSessionTokenGenerator } from '../adapters/crypto/OpaqueSessionTokenGenerator.js';
import { createDatabase, type Database } from '../adapters/postgres/connection.js';
import { UserRepositoryPg } from '../adapters/postgres/UserRepositoryPg.js';
import { loadConfig, type AppConfig } from '../config.js';
import type { Role, User } from '../domain/auth/User.js';
import { buildApp } from '../http/app.js';
import { sessions, users } from '../db/schema.js';

export interface TestContext {
  readonly app: FastifyInstance;
  readonly db: Database;
  readonly config: AppConfig;
  readonly close: () => Promise<void>;
}

export function testDatabaseUrl(): string {
  const url = process.env['DATABASE_URL'];
  if (url === undefined || url === '') {
    throw new Error('DATABASE_URL nao definida para os testes.');
  }
  return url;
}

export interface TestContextOptions {
  readonly env?: NodeJS.ProcessEnv;
  /**
   * Registra rotas extras ANTES de `app.ready()`.
   *
   * Existe para que o teste do default-negar possa registrar uma rota SEM
   * `config.authorize` — o caso que nao pode existir em producao e que, por
   * isso, nao da para provar com as rotas reais.
   */
  readonly registerExtra?: (app: FastifyInstance) => void;
}

export async function createTestContext(options: TestContextOptions = {}): Promise<TestContext> {
  const config = loadConfig({ ...process.env, ...options.env });
  const { db, sql, close: closeDb } = createDatabase({
    databaseUrl: config.DATABASE_URL,
    poolMax: config.DATABASE_POOL_MAX,
  });

  const app = await buildApp({ config, db, sql });
  options.registerExtra?.(app);
  await app.ready();

  return {
    app,
    db,
    config,
    close: async () => {
      await app.close();
      await closeDb();
    },
  };
}

/** Limpa o estado entre testes. `users` cascateia para `sessions` pela FK. */
export async function truncateAll(db: Database): Promise<void> {
  await db.delete(sessions);
  await db.delete(users);
}

export interface SeededUser {
  readonly user: User;
  readonly password: string;
}

let emailCounter = 0;

export async function seedUser(
  db: Database,
  role: Role,
  password = 'senha-de-teste-forte-123',
): Promise<SeededUser> {
  emailCounter += 1;
  const repo = new UserRepositoryPg(db);
  const hasher = new Argon2PasswordHasher();

  const user = await repo.create({
    email: `teste-${String(emailCounter)}-${role}@exemplo.test`,
    passwordHash: await hasher.hash(password),
    role,
  });

  return { user, password };
}

/** Faz login de verdade e devolve o cookie bruto, como um navegador faria. */
export async function loginAndGetCookie(
  app: FastifyInstance,
  email: string,
  password: string,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });

  if (response.statusCode !== 200) {
    throw new Error(`login de teste falhou: ${String(response.statusCode)} ${response.body}`);
  }

  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;

  if (raw === undefined) {
    throw new Error('login de teste nao devolveu Set-Cookie');
  }

  return raw.split(';')[0] ?? '';
}

/**
 * Insere uma sessao JA EXPIRADA, como o banco realmente a teria.
 *
 * Nao da para "envelhecer" uma sessao com UPDATE: a constraint
 * `sessions_expira_depois_de_criada` rejeita `expires_at <= created_at` — e
 * corretamente, porque isso e dado sem sentido. Entao a sessao expirada e
 * criada como tal: nascida ha dois dias, expirada ontem.
 *
 * Devolve o token em claro, para montar o cookie.
 */
export async function insertExpiredSession(db: Database, userId: string): Promise<string> {
  const tokens = new OpaqueSessionTokenGenerator();
  const token = tokens.generate();
  const agora = Date.now();

  await db.insert(sessions).values({
    userId,
    tokenHash: tokens.hash(token),
    createdAt: new Date(agora - 2 * 24 * 3600 * 1000),
    expiresAt: new Date(agora - 1 * 24 * 3600 * 1000),
  });

  return token;
}
