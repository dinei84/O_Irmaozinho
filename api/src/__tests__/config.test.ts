/**
 * Configuracao — a porta do pooler e regra de CODIGO, validada no arranque.
 *
 * AGENTS.md 3.5 / D-05: a API conecta pelo Supavisor em transaction mode. O bug
 * de esgotamento de conexoes so aparece sob carga, como erro intermitente — por
 * isso a checagem e aqui, e nao numa recomendacao de operacao.
 */

import { describe, expect, it } from 'vitest';

import { SUPAVISOR_TRANSACTION_PORT, assertPooledConnection, loadConfig } from '../config.js';

const URL_VALIDA = `postgresql://api:senha@pooler.exemplo:${String(SUPAVISOR_TRANSACTION_PORT)}/postgres`;

describe('assertPooledConnection', () => {
  it('aceita a porta do Supavisor em transaction mode', () => {
    expect(() => {
      assertPooledConnection(URL_VALIDA);
    }).not.toThrow();
  });

  it('REJEITA a porta de conexao direta do Postgres', () => {
    expect(() => {
      assertPooledConnection('postgresql://api:senha@db.exemplo:5432/postgres');
    }).toThrow(/6543/);
  });

  it('rejeita URL sem porta explicita (o default seria a conexao direta)', () => {
    expect(() => {
      assertPooledConnection('postgresql://api:senha@db.exemplo/postgres');
    }).toThrow(/6543/);
  });

  it('rejeita URL malformada', () => {
    expect(() => {
      assertPooledConnection('nao-e-url');
    }).toThrow(/URL valida/);
  });
});

describe('loadConfig', () => {
  it('falha quando DATABASE_URL nao usa a porta do pooler', () => {
    expect(() =>
      loadConfig({ DATABASE_URL: 'postgresql://api:senha@db.exemplo:5432/postgres' }),
    ).toThrow(/6543/);
  });

  it('falha quando DATABASE_URL esta ausente', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('aplica defaults seguros: COOKIE_SECURE ligado', () => {
    const config = loadConfig({ DATABASE_URL: URL_VALIDA });

    expect(config.COOKIE_SECURE).toBe(true);
    expect(config.PORT).toBe(8080);
    expect(config.sessionTtlSeconds).toBe(12 * 3600);
  });

  it('so desliga COOKIE_SECURE por decisao explicita', () => {
    const config = loadConfig({ DATABASE_URL: URL_VALIDA, COOKIE_SECURE: 'false' });

    expect(config.COOKIE_SECURE).toBe(false);
  });

  it('rejeita NODE_ENV fora do conjunto conhecido', () => {
    expect(() => loadConfig({ DATABASE_URL: URL_VALIDA, NODE_ENV: 'producao' })).toThrow(
      /NODE_ENV/,
    );
  });
});
