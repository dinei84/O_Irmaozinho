/**
 * Implementacao Postgres do `UserRepository` (Drizzle).
 *
 * SQL vive SO aqui (AGENTS.md 2.2). Nenhum tipo do Drizzle sai desta classe: os
 * metodos devolvem entidades de dominio, convertidas por `toDomain`.
 */

import { eq } from 'drizzle-orm';

import {
  normalizeEmail,
  toPublicUser,
  type User,
  type UserWithCredential,
} from '../../domain/auth/User.js';
import { DomainError } from '../../domain/errors.js';
import type { CreateUserInput, UserRepository } from '../../ports/repositories/UserRepository.js';
import { users, type UserRow } from '../../db/schema.js';
import type { Database } from './connection.js';

function toDomainWithCredential(row: UserRow): UserWithCredential {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    passwordHash: row.passwordHash,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Projecao PUBLICA — descarta a credencial.
 *
 * Usada por tudo que nao e o fluxo de login. Nao basta declarar o retorno como
 * `User`: TypeScript e estrutural, entao um objeto com `passwordHash` a mais
 * passa por uma assinatura `User` sem reclamar — e vai inteiro para o
 * `JSON.stringify` da resposta. Foi exatamente assim que o hash vazou em
 * `GET /api/auth/me` durante esta OS, e o descarte explicito e o que fecha isso.
 */
function toPublicDomain(row: UserRow): User {
  return toPublicUser(toDomainWithCredential(row));
}

export class UserRepositoryPg implements UserRepository {
  constructor(private readonly db: Database) {}

  async findByEmailWithCredential(email: string): Promise<UserWithCredential | null> {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)))
      .limit(1);

    const row = rows[0];
    return row === undefined ? null : toDomainWithCredential(row);
  }

  async findById(id: string): Promise<User | null> {
    const rows = await this.db.select().from(users).where(eq(users.id, id)).limit(1);

    const row = rows[0];
    return row === undefined ? null : toPublicDomain(row);
  }

  async create(input: CreateUserInput): Promise<User> {
    const rows = await this.db
      .insert(users)
      .values({
        email: normalizeEmail(input.email),
        passwordHash: input.passwordHash,
        role: input.role,
      })
      .returning();

    const row = rows[0];
    if (row === undefined) {
      // Insert com `returning()` sempre devolve a linha; chegar aqui e invariante
      // quebrada, nao erro de entrada.
      throw new DomainError('CONFLICT', 'Nao foi possivel criar o usuario');
    }

    return toPublicDomain(row);
  }

  async updateCredentialAndRole(id: string, passwordHash: string, role: User['role']): Promise<User> {
    const rows = await this.db
      .update(users)
      .set({ passwordHash, role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();

    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('NOT_FOUND', 'Usuario nao encontrado');
    }

    return toPublicDomain(row);
  }
}
