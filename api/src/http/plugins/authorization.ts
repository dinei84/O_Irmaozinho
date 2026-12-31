/**
 * Autenticacao e autorizacao — O PERIMETRO (AGENTS.md 4.1).
 *
 * Na arquitetura antiga o perimetro eram 426 linhas de `firestore.rules`. Aqui
 * ele e codigo, e o risco muda de natureza: uma regra esquecida **nao falha em
 * teste nenhum — ela simplesmente libera**.
 *
 * A resposta a esse risco e esta: o default e NEGAR.
 *
 * Toda rota declara `config.authorize`. "Publico" e uma decisao declarada
 * (`PUBLICO`), nunca a ausencia de uma. Uma rota registrada sem declaracao e
 * negada com 403 e registra `error` no log do servidor — esquecer a declaracao
 * produz uma rota quebrada e barulhenta, que e detectavel, em vez de uma rota
 * aberta e silenciosa, que nao e.
 *
 * Os dois hooks sao separados de proposito:
 *   1. autenticacao — "quem e?"  (resolve a sessao; nao decide nada)
 *   2. autorizacao  — "pode?"    (le a politica da rota; decide)
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { AuthenticatedActor } from '../../domain/auth/Session.js';
import type { Role } from '../../domain/auth/User.js';
import type { SessionTokenGenerator } from '../../ports/AuthProvider.js';
import type { SessionRepository } from '../../ports/repositories/SessionRepository.js';

export const SESSION_COOKIE_NAME = 'oi_session';

/**
 * Politica de autorizacao de uma rota.
 *
 * Uniao discriminada de proposito: nao existe o estado "nem publico nem com
 * roles". O compilador impede a rota meio-declarada.
 */
export type AuthorizationPolicy =
  | { readonly public: true }
  | { readonly public: false; readonly roles: readonly Role[] };

/** Publico — decisao declarada, com nome, para aparecer no diff e na revisao. */
export const PUBLICO: AuthorizationPolicy = { public: true };

/** Exige sessao valida e uma das roles indicadas. */
export function exigeRole(...roles: readonly Role[]): AuthorizationPolicy {
  if (roles.length === 0) {
    // Lista vazia negaria todo mundo de um jeito que parece permissivo na
    // leitura. Melhor quebrar no arranque do que registrar a rota.
    throw new Error('exigeRole() precisa de ao menos uma role');
  }
  return { public: false, roles };
}

/** Exige apenas sessao valida, qualquer role. */
export const AUTENTICADO = exigeRole('admin', 'user');

/** Exige sessao valida com role de administrador. */
export const SOMENTE_ADMIN = exigeRole('admin');

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * OBRIGATORIO em toda rota. Sem isto, a rota e negada (ver cabecalho).
     * Nao tem default — `authorize?:` e opcional no tipo apenas porque Fastify
     * registra rotas internas proprias; a ausencia e tratada como negacao.
     */
    authorize?: AuthorizationPolicy;
  }

  interface FastifyRequest {
    /** Ator resolvido pelo hook de autenticacao. `undefined` = anonimo. */
    auth?: AuthenticatedActor | undefined;
  }
}

export interface AuthorizationDeps {
  readonly sessions: SessionRepository;
  readonly tokens: SessionTokenGenerator;
}

function negar(request: FastifyRequest, reply: FastifyReply, status: 401 | 403): void {
  // Corpo generico: nao se diz ao cliente qual regra falhou nem se o recurso
  // existe.
  const body =
    status === 401
      ? { error: { code: 'UNAUTHENTICATED', message: 'Autenticacao necessaria' } }
      : { error: { code: 'FORBIDDEN', message: 'Acesso negado' } };

  request.log.info({ status, url: request.url }, 'acesso negado');
  void reply.status(status).send(body);
}

export function registerAuthorization(app: FastifyInstance, deps: AuthorizationDeps): void {
  /** 1. AUTENTICACAO — resolve quem e. Nao decide nada, nao rejeita nada. */
  app.addHook('onRequest', async (request) => {
    const token = request.cookies[SESSION_COOKIE_NAME];

    if (token === undefined || token === '') {
      request.auth = undefined;
      return;
    }

    // A role vem da tabela, no mesmo SELECT, a cada requisicao (AGENTS.md 4.3).
    // Sessao expirada nao e resolvida: o filtro esta na query.
    const actor = await deps.sessions.findActorByTokenHash(deps.tokens.hash(token), new Date());

    request.auth = actor ?? undefined;
  });

  /** 2. AUTORIZACAO — le a politica da rota e decide. Default: negar. */
  app.addHook('onRequest', async (request, reply) => {
    // Nenhuma rota casou com a URL: nao ha handler para autorizar, e quem
    // responde e o handler de 404. Negar aqui transformaria todo 404 em 403 e
    // nao protegeria nada — nao existe codigo para proteger.
    if (request.routeOptions.url === undefined) {
      return;
    }

    const policy = request.routeOptions.config.authorize;

    if (policy === undefined) {
      /**
       * DEFAULT: NEGAR.
       *
       * Rota registrada sem declaracao de autorizacao. Isto e bug de quem
       * escreveu a rota, nao do cliente: por isso `error` no log, com a URL, e
       * 403 na resposta.
       */
      request.log.error(
        { url: request.routeOptions.url, method: request.method },
        'rota sem config.authorize — negada por default (AGENTS.md 4.1)',
      );
      negar(request, reply, 403);
      return;
    }

    if (policy.public) {
      return;
    }

    const actor = request.auth;

    if (actor === undefined) {
      negar(request, reply, 401);
      return;
    }

    if (!policy.roles.includes(actor.role)) {
      negar(request, reply, 403);
      return;
    }
  });
}
