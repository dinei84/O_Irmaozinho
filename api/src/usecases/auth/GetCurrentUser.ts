/**
 * Caso de uso: devolver o usuario da sessao corrente.
 *
 * O ator ja foi resolvido pelo middleware de autenticacao; aqui se le o perfil
 * atual da tabela, para que a resposta reflita o estado do banco e nao um
 * retrato preso na sessao.
 */

import type { User } from '../../domain/auth/User.js';
import { DomainError } from '../../domain/errors.js';
import type { UserRepository } from '../../ports/repositories/UserRepository.js';

export class GetCurrentUser {
  constructor(private readonly users: UserRepository) {}

  async execute(userId: string): Promise<User> {
    const user = await this.users.findById(userId);

    if (user === null) {
      // Sessao valida apontando para usuario inexistente: a FK com ON DELETE
      // CASCADE torna isto improvavel, mas nao se responde 200 com corpo vazio.
      throw new DomainError('UNAUTHENTICATED', 'Sessao invalida');
    }

    return user;
  }
}
