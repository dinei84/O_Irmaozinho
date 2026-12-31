/**
 * Caso de uso: autenticar e abrir sessao.
 *
 * Recebe dado JA validado no limite (AGENTS.md 3.1) — a rota faz o `parse` com
 * Zod antes de chamar aqui.
 */

import { expiryFrom } from '../../domain/auth/Session.js';
import { normalizeEmail, toPublicUser, type User } from '../../domain/auth/User.js';
import { DomainError } from '../../domain/errors.js';
import type { PasswordHasher, SessionTokenGenerator } from '../../ports/AuthProvider.js';
import type { SessionRepository } from '../../ports/repositories/SessionRepository.js';
import type { UserRepository } from '../../ports/repositories/UserRepository.js';

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface LoginResult {
  readonly user: User;
  /** Token em claro — vai para o cookie e nunca e persistido nem logado. */
  readonly token: string;
  readonly expiresAt: Date;
}

export class LoginUser {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: SessionTokenGenerator,
    private readonly sessionTtlSeconds: number,
  ) {}

  async execute(input: LoginInput, now: Date = new Date()): Promise<LoginResult> {
    const email = normalizeEmail(input.email);
    const found = await this.users.findByEmailWithCredential(email);

    /**
     * Usuario inexistente e senha errada devolvem o MESMO erro, e ambos pagam o
     * custo do hash.
     *
     * Sem o hash falso no ramo "usuario nao existe", o tempo de resposta
     * diferencia os dois casos e vira enumeracao de e-mails cadastrados.
     */
    if (found === null) {
      await this.hasher.verify(FAKE_HASH, input.password);
      throw new DomainError('CREDENCIAIS_INVALIDAS', 'E-mail ou senha invalidos');
    }

    const senhaConfere = await this.hasher.verify(found.passwordHash, input.password);
    if (!senhaConfere) {
      throw new DomainError('CREDENCIAIS_INVALIDAS', 'E-mail ou senha invalidos');
    }

    const token = this.tokens.generate();
    const expiresAt = expiryFrom(now, this.sessionTtlSeconds);

    await this.sessions.create({
      userId: found.id,
      tokenHash: this.tokens.hash(token),
      expiresAt,
    });

    return { user: toPublicUser(found), token, expiresAt };
  }
}

/**
 * Hash argon2id descartavel, de uma senha aleatoria, usado so para igualar o
 * tempo do ramo "usuario nao existe". Nao e segredo e nao abre nada.
 */
const FAKE_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Iu1Qp7l4Rr3xJ0r7bZq0bqfJ9Xk9m1Qp0rJ3zZq0bqc';
