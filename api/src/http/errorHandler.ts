/**
 * Handler UNICO de erro (AGENTS.md 3.2).
 *
 * O dominio lanca erro tipado sem saber o que e HTTP; a traducao para status
 * code acontece aqui, num lugar so.
 *
 * Regra que vale para todo ramo: **nunca** vazar mensagem do banco, stack trace
 * ou nome de tabela para o cliente. O detalhe completo vai para o log do
 * servidor; o cliente recebe uma mensagem generica. O default de qualquer erro
 * desconhecido e 500 com corpo generico — nao se repassa `error.message` de
 * origem desconhecida, porque e exatamente por ali que um `relation "users"
 * does not exist` ou uma credencial em string de conexao chegariam ao navegador.
 */

import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

import { isDomainError, type DomainErrorCode } from '../domain/errors.js';

const STATUS_BY_DOMAIN_CODE: Record<DomainErrorCode, number> = {
  UNAUTHENTICATED: 401,
  SESSAO_EXPIRADA: 401,
  CREDENCIAIS_INVALIDAS: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  CONFLICT: 409,
};

export interface ErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: readonly { readonly path: string; readonly message: string }[];
  };
}

const ERRO_INTERNO: ErrorBody = {
  error: {
    code: 'INTERNAL',
    message: 'Erro interno. Tente novamente.',
  },
};

export function registerErrorHandler(app: {
  setErrorHandler: (
    handler: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => void,
  ) => unknown;
}): void {
  app.setErrorHandler((error, request, reply) => {
    if (isDomainError(error)) {
      const status = STATUS_BY_DOMAIN_CODE[error.code];
      request.log.info({ code: error.code }, 'erro de dominio');
      void reply.status(status).send({ error: { code: error.code, message: error.message } });
      return;
    }

    if (error instanceof ZodError) {
      // Detalhe de validacao e seguro: vem do NOSSO schema, nao do banco.
      void reply.status(400).send({
        error: {
          code: 'INVALID_INPUT',
          message: 'Dados invalidos',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
      return;
    }

    // Erros que o proprio Fastify classifica com status de cliente (validacao de
    // schema, payload malformado, rate limit 429) ja tem corpo seguro e status
    // correto. Repassamos o status, mas normalizamos o corpo.
    const status = typeof error.statusCode === 'number' ? error.statusCode : 500;

    if (status >= 400 && status < 500) {
      request.log.warn({ err: error, status }, 'requisicao rejeitada');
      void reply.status(status).send({
        error: {
          code: status === 429 ? 'RATE_LIMITED' : 'BAD_REQUEST',
          message:
            status === 429
              ? 'Tentativas demais. Aguarde e tente novamente.'
              : 'Requisicao invalida',
        },
      });
      return;
    }

    // Desconhecido: log completo no servidor, corpo generico para o cliente.
    request.log.error({ err: error }, 'erro nao tratado');
    void reply.status(500).send(ERRO_INTERNO);
  });
}
