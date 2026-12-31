/**
 * Port de persistencia de sessoes (D-14).
 *
 * `tokenHash` e sempre o hash do token, nunca o token. A API recebe o token no
 * cookie, calcula o hash e consulta por ele.
 */

import type { AuthenticatedActor, Session } from '../../domain/auth/Session.js';

export interface CreateSessionInput {
  readonly userId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface SessionRepository {
  create(input: CreateSessionInput): Promise<Session>;

  /**
   * Resolve o ator da requisicao a partir do hash do token.
   *
   * Devolve a role lida da TABELA no mesmo SELECT — nunca de um token. E o que
   * garante que rebaixar um admin tem efeito na requisicao seguinte (AGENTS.md 4.3).
   * Sessao expirada nao e devolvida.
   */
  findActorByTokenHash(tokenHash: string, now: Date): Promise<AuthenticatedActor | null>;

  /** Invalida a sessao no banco, nao so o cookie. Devolve true se havia sessao. */
  deleteByTokenHash(tokenHash: string): Promise<boolean>;

  deleteAllForUser(userId: string): Promise<number>;

  /** Limpeza das expiradas — apoiada pelo indice em `expires_at`. */
  deleteExpired(now: Date): Promise<number>;
}
