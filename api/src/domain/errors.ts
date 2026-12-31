/**
 * Erros de dominio — tipados, lancados pelo dominio e pelos use-cases sem saber
 * o que e HTTP (AGENTS.md 3.2). A traducao para status code acontece num unico
 * handler em http/errorHandler.ts.
 *
 * Nunca carregue mensagem de banco, stack trace ou nome de tabela aqui: o campo
 * `message` e exposto ao cliente.
 */

export const DOMAIN_ERROR_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID_INPUT',
  'CONFLICT',
  'CREDENCIAIS_INVALIDAS',
  'SESSAO_EXPIRADA',
] as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

export class DomainError extends Error {
  public readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
