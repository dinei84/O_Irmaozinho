/**
 * Hash de senha com argon2id (D-14).
 *
 * Parametros dentro da recomendacao do OWASP para argon2id (memoria >= 19 MiB,
 * >= 2 iteracoes). Em Cloud Run, com um unico usuario real, sobra folga.
 */

import { hash, verify, type Options } from '@node-rs/argon2';

import type { PasswordHasher } from '../../ports/AuthProvider.js';

/**
 * `Algorithm.Argon2id` da biblioteca.
 *
 * O valor e escrito aqui, e nao importado do enum, porque `Algorithm` e um
 * `const enum` AMBIENTE e `verbatimModuleSyntax` (ligado no tsconfig) proibe
 * acessa-lo. Para que isto nunca vire um numero errado em silencio, o teste
 * `Argon2PasswordHasher.test.ts` verifica que o hash produzido comeca com
 * `$argon2id$` — ou seja, o algoritmo real e conferido, nao presumido.
 */
const ARGON2ID = 2 satisfies NonNullable<Options['algorithm']>;

const ARGON2_OPTIONS: Options = {
  /*
   * `Algorithm` e um `const enum` AMBIENTE: nao da para importa-lo sob
   * `verbatimModuleSyntax` + `isolatedModules`, entao o valor literal e o unico
   * caminho. O algoritmo real e conferido pelo teste do prefixo `$argon2id$` —
   * presumido, nunca.
   */
  // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
  algorithm: ARGON2ID,
  memoryCost: 19_456, // KiB == 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export class Argon2PasswordHasher implements PasswordHasher {
  async hash(plainPassword: string): Promise<string> {
    return hash(plainPassword, ARGON2_OPTIONS);
  }

  /**
   * NUNCA lanca por hash malformado — devolve `false`.
   *
   * Um registro corrompido no banco viraria 500, e um 500 so no usuario
   * corrompido e justamente o sinal que diferencia "usuario existe" de "usuario
   * nao existe" para quem esta sondando.
   */
  async verify(hashed: string, plainPassword: string): Promise<boolean> {
    try {
      return await verify(hashed, plainPassword, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }
}
