/**
 * Sessao opaca (D-14) — entidade de dominio pura.
 *
 * O token e opaco e persistido em tabela, nao um JWT: da revogacao imediata e
 * dispensa rotacao de segredo. O que trafega no cookie e o token; o que o banco
 * guarda e o hash dele, para que vazamento de dump nao vire sessao valida.
 */

import type { Role } from './User.js';

export interface Session {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

/** Quem esta fazendo a requisicao, ja resolvido a partir da sessao. */
export interface AuthenticatedActor {
  readonly userId: string;
  readonly email: string;
  readonly role: Role;
  readonly sessionId: string;
}

export function isExpired(session: Session, now: Date): boolean {
  return session.expiresAt.getTime() <= now.getTime();
}

export function expiryFrom(now: Date, ttlSeconds: number): Date {
  return new Date(now.getTime() + ttlSeconds * 1000);
}
