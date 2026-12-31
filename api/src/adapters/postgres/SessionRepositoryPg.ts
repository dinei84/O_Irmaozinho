/**
 * Implementacao Postgres do `SessionRepository` (Drizzle).
 *
 * SQL vive SO aqui (AGENTS.md 2.2).
 */

import { and, eq, gt, lte, sql as raw } from 'drizzle-orm';

import type { AuthenticatedActor, Session } from '../../domain/auth/Session.js';
import { DomainError } from '../../domain/errors.js';
import type {
  CreateSessionInput,
  SessionRepository,
} from '../../ports/repositories/SessionRepository.js';
import { sessions, users, type SessionRow } from '../../db/schema.js';
import type { Database } from './connection.js';

function toDomain(row: SessionRow): Session {
  return {
    id: row.id,
    userId: row.userId,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

export class SessionRepositoryPg implements SessionRepository {
  constructor(private readonly db: Database) {}

  async create(input: CreateSessionInput): Promise<Session> {
    const rows = await this.db
      .insert(sessions)
      .values({
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      })
      .returning();

    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('CONFLICT', 'Nao foi possivel criar a sessao');
    }

    return toDomain(row);
  }

  /**
   * Resolve o ator num unico SELECT com JOIN.
   *
   * A role vem da TABELA `users`, lida nesta requisicao — nunca de um token.
   * E o que faz rebaixar um admin ter efeito imediato (AGENTS.md 4.3). Sessao
   * expirada nao e devolvida: o filtro `expires_at > now` esta na clausula, nao
   * em codigo depois da leitura.
   */
  async findActorByTokenHash(tokenHash: string, now: Date): Promise<AuthenticatedActor | null> {
    const rows = await this.db
      .select({
        sessionId: sessions.id,
        userId: users.id,
        email: users.email,
        role: users.role,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    return row === undefined
      ? null
      : {
          sessionId: row.sessionId,
          userId: row.userId,
          email: row.email,
          role: row.role,
        };
  }

  async deleteByTokenHash(tokenHash: string): Promise<boolean> {
    const rows = await this.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .returning({ id: sessions.id });

    return rows.length > 0;
  }

  async deleteAllForUser(userId: string): Promise<number> {
    const rows = await this.db
      .delete(sessions)
      .where(eq(sessions.userId, userId))
      .returning({ id: sessions.id });

    return rows.length;
  }

  async deleteExpired(now: Date): Promise<number> {
    const rows = await this.db
      .delete(sessions)
      .where(lte(sessions.expiresAt, now))
      .returning({ id: sessions.id });

    return rows.length;
  }

  /**
   * Exemplo vivo de keyset pagination no adapter, usado pelos testes do helper
   * de paginacao. Fica aqui, e nao num repositorio de dominio, porque esta OS
   * nao pode criar entidade de dominio nenhuma — mas o envelope precisa nascer
   * exercitado contra SQL real, nao so contra array em memoria.
   */
  async listByUserKeyset(
    userId: string,
    limit: number,
    cursor: { createdAt: Date; id: string } | null,
  ): Promise<Session[]> {
    /**
     * Comparacao de TUPLA — e o coracao do keyset.
     *
     * Os parametros levam cast explicito (`::timestamptz`, `::uuid`): dentro de
     * uma tupla o driver nao tem como inferir o tipo pelo contexto, e sem o cast
     * o bind falha. Cast explicito tambem deixa o indice composto utilizavel.
     */
    const keysetFilter =
      cursor === null
        ? undefined
        : raw`(${sessions.createdAt}, ${sessions.id}) < (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`;

    const rows = await this.db
      .select()
      .from(sessions)
      .where(keysetFilter === undefined ? eq(sessions.userId, userId) : and(eq(sessions.userId, userId), keysetFilter))
      .orderBy(raw`${sessions.createdAt} DESC, ${sessions.id} DESC`)
      // Le uma linha a mais do que o pedido: a existencia dela e o que diz se ha
      // proxima pagina, sem COUNT(*).
      .limit(limit + 1);

    return rows.map(toDomain);
  }
}
