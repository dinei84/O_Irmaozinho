/**
 * Regras puras do dominio de autenticacao — sem banco, sem HTTP.
 */

import { describe, expect, it } from 'vitest';

import { expiryFrom, isExpired, type Session } from '../auth/Session.js';
import { DEFAULT_ROLE, isRole, normalizeEmail, toPublicUser } from '../auth/User.js';

function sessao(expiresAt: Date): Session {
  return {
    id: '3f1b9d2a-0000-4000-8000-000000000001',
    userId: '3f1b9d2a-0000-4000-8000-000000000002',
    expiresAt,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

describe('normalizeEmail', () => {
  it('baixa a caixa e remove espaco nas bordas', () => {
    expect(normalizeEmail('  Dinei@Exemplo.COM ')).toBe('dinei@exemplo.com');
  });

  it('e idempotente', () => {
    const uma = normalizeEmail(' A@B.com ');
    expect(normalizeEmail(uma)).toBe(uma);
  });
});

describe('isRole', () => {
  it('aceita so as roles conhecidas', () => {
    expect(isRole('admin')).toBe(true);
    expect(isRole('user')).toBe(true);
  });

  it('recusa qualquer outra coisa', () => {
    expect(isRole('superadmin')).toBe(false);
    expect(isRole('')).toBe(false);
    expect(isRole(undefined)).toBe(false);
    expect(isRole(1)).toBe(false);
  });

  it('o default e a role de menor privilegio', () => {
    expect(DEFAULT_ROLE).toBe('user');
  });
});

describe('toPublicUser', () => {
  it('descarta a credencial', () => {
    const publico = toPublicUser({
      id: '3f1b9d2a-0000-4000-8000-000000000002',
      email: 'a@b.com',
      role: 'admin',
      passwordHash: '$argon2id$segredo',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(Object.keys(publico).sort()).toEqual([
      'createdAt',
      'email',
      'id',
      'role',
      'updatedAt',
    ]);
    expect(JSON.stringify(publico)).not.toContain('argon2');
  });
});

describe('isExpired', () => {
  it('considera expirada no limite exato (>=), nao so depois', () => {
    const limite = new Date('2026-01-02T00:00:00.000Z');
    expect(isExpired(sessao(limite), limite)).toBe(true);
  });

  it('nao considera expirada antes do limite', () => {
    expect(
      isExpired(sessao(new Date('2026-01-02T00:00:00.000Z')), new Date('2026-01-01T23:59:59.000Z')),
    ).toBe(false);
  });
});

describe('expiryFrom', () => {
  it('soma o TTL em segundos', () => {
    const agora = new Date('2026-01-01T00:00:00.000Z');
    expect(expiryFrom(agora, 3600).toISOString()).toBe('2026-01-01T01:00:00.000Z');
  });
});
