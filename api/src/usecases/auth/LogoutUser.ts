/**
 * Caso de uso: encerrar sessao.
 *
 * Invalida a sessao NO BANCO, nao so o cookie — e o que da a revogacao imediata
 * que justificou escolher sessao opaca em vez de JWT (D-14). Apagar so o cookie
 * deixaria o token valido para quem ja o tivesse copiado.
 */

import type { SessionTokenGenerator } from '../../ports/AuthProvider.js';
import type { SessionRepository } from '../../ports/repositories/SessionRepository.js';

export class LogoutUser {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokenGenerator,
  ) {}

  /**
   * Idempotente: token ausente ou desconhecido nao e erro. O cliente queria
   * ficar deslogado, e ele esta.
   */
  async execute(token: string | undefined): Promise<void> {
    if (token === undefined || token === '') {
      return;
    }

    await this.sessions.deleteByTokenHash(this.tokens.hash(token));
  }
}
