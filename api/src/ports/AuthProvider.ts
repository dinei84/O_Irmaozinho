/**
 * Ports de autenticacao (D-11: port global).
 *
 * Separa "como se guarda uma senha" e "como se gera um token" das regras que os
 * usam. Trocar argon2id por outro algoritmo, ou o gerador de token, nao toca
 * nenhum use-case.
 */

export interface PasswordHasher {
  hash(plainPassword: string): Promise<string>;

  /**
   * Verifica a senha. NUNCA lanca por hash malformado — devolve `false`, para
   * que um registro corrompido no banco nao vire 500 nem sinal para o atacante.
   */
  verify(hash: string, plainPassword: string): Promise<boolean>;
}

export interface SessionTokenGenerator {
  /** Token opaco, imprevisivel, seguro para cookie. */
  generate(): string;

  /** Hash deterministico do token — e o que vai para o banco. */
  hash(token: string): string;
}
