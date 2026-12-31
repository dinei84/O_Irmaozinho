/**
 * Port de persistencia de usuarios (D-11: ports de persistencia sao GLOBAIS).
 *
 * Interface pura: nenhum tipo do Drizzle, do postgres-js ou do Supabase
 * atravessa esta fronteira. E isso que torna o provedor de banco recambiavel —
 * foi exatamente por vazar os proprios tipos aqui que o Prisma foi descartado
 * em D-08.
 */

import type { Role, User, UserWithCredential } from '../../domain/auth/User.js';

export interface CreateUserInput {
  readonly email: string;
  readonly passwordHash: string;
  readonly role: Role;
}

export interface UserRepository {
  /** Busca por e-mail normalizado, trazendo a credencial. So o login usa isto. */
  findByEmailWithCredential(email: string): Promise<UserWithCredential | null>;

  findById(id: string): Promise<User | null>;

  create(input: CreateUserInput): Promise<User>;

  /** Usado pelo seed idempotente do administrador. */
  updateCredentialAndRole(id: string, passwordHash: string, role: Role): Promise<User>;
}
