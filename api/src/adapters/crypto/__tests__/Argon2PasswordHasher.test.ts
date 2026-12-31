/**
 * Hash de senha — prova que o algoritmo REALMENTE usado e argon2id (D-14).
 *
 * O valor do algoritmo e escrito a mao no adapter (o enum da biblioteca e um
 * `const enum` ambiente, incompativel com `verbatimModuleSyntax`). Este teste e
 * o que impede que esse numero vire outro algoritmo em silencio.
 */

import { describe, expect, it } from 'vitest';

import { Argon2PasswordHasher } from '../Argon2PasswordHasher.js';
import { OpaqueSessionTokenGenerator, hashesEqual } from '../OpaqueSessionTokenGenerator.js';

const hasher = new Argon2PasswordHasher();

describe('Argon2PasswordHasher', () => {
  it('produz hash no formato PHC de ARGON2ID, com os parametros esperados', async () => {
    const hash = await hasher.hash('senha-de-teste-forte-123');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456');
    expect(hash).toContain('t=2');
    expect(hash).toContain('p=1');
  });

  it('usa salt aleatorio: a mesma senha gera hashes diferentes', async () => {
    const a = await hasher.hash('senha-de-teste-forte-123');
    const b = await hasher.hash('senha-de-teste-forte-123');

    expect(a).not.toBe(b);
  });

  it('verifica a senha correta', async () => {
    const hash = await hasher.hash('senha-de-teste-forte-123');

    await expect(hasher.verify(hash, 'senha-de-teste-forte-123')).resolves.toBe(true);
  });

  it('recusa a senha errada', async () => {
    const hash = await hasher.hash('senha-de-teste-forte-123');

    await expect(hasher.verify(hash, 'senha-de-teste-forte-124')).resolves.toBe(false);
  });

  it('devolve false (nao lanca) para hash malformado', async () => {
    // Registro corrompido no banco nao pode virar 500: um 500 so no usuario
    // corrompido e sinal para quem esta sondando.
    await expect(hasher.verify('isto-nao-e-um-hash', 'qualquer-senha')).resolves.toBe(false);
    await expect(hasher.verify('', 'qualquer-senha')).resolves.toBe(false);
  });
});

describe('OpaqueSessionTokenGenerator', () => {
  const tokens = new OpaqueSessionTokenGenerator();

  it('gera token opaco, longo e seguro para URL/cookie', () => {
    const token = tokens.generate();

    expect(token.length).toBeGreaterThanOrEqual(42);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('nao repete tokens', () => {
    const gerados = new Set(Array.from({ length: 200 }, () => tokens.generate()));

    expect(gerados.size).toBe(200);
  });

  it('o hash e deterministico e diferente do token', () => {
    const token = tokens.generate();
    const hash = tokens.hash(token);

    expect(hash).toBe(tokens.hash(token));
    expect(hash).not.toBe(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('hashesEqual compara sem vazar por tamanho diferente', () => {
    const token = tokens.generate();

    expect(hashesEqual(tokens.hash(token), tokens.hash(token))).toBe(true);
    expect(hashesEqual(tokens.hash(token), tokens.hash(tokens.generate()))).toBe(false);
    expect(hashesEqual('curto', tokens.hash(token))).toBe(false);
  });
});
