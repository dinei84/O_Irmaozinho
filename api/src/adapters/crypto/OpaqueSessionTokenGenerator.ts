/**
 * Gerador de token de sessao opaco (D-14).
 *
 * - 32 bytes de `randomBytes` em base64url: imprevisivel, seguro para cookie.
 * - O que vai para o banco e o SHA-256 do token, nunca o token. Um dump do banco
 *   nao vira sessao valida.
 *
 * SHA-256 (e nao argon2) e suficiente e correto aqui: o token ja tem 256 bits de
 * entropia, entao nao existe ataque de dicionario a defender — e o hash precisa
 * ser deterministico e barato, porque roda em toda requisicao autenticada.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import type { SessionTokenGenerator } from '../../ports/AuthProvider.js';

const TOKEN_BYTES = 32;

export class OpaqueSessionTokenGenerator implements SessionTokenGenerator {
  generate(): string {
    return randomBytes(TOKEN_BYTES).toString('base64url');
  }

  hash(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }
}

/** Comparacao de hashes em tempo constante, para uso fora da consulta indexada. */
export function hashesEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return timingSafeEqual(bufferA, bufferB);
}
