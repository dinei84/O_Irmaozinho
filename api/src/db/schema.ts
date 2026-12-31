/**
 * Schema Drizzle — o contrato de dados (AGENTS.md 3.3).
 *
 * Apenas o que a autenticacao exige. Nenhuma tabela de dominio (`content`,
 * `comments`, `likes`, `products`, `suppliers`, `orders`) nasce nesta OS: sao as
 * Fases 2 a 4.
 *
 * Toda tabela nasce com NOT NULL onde aplicavel, CHECK onde ha dominio restrito,
 * FOREIGN KEY e UNIQUE. Constraint no banco e a ultima linha de defesa contra
 * dado corrompido; a validacao na API e o que devolve erro legivel. As duas sao
 * obrigatorias e nao se substituem.
 */

import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { ROLES } from '../domain/auth/User.js';

/**
 * Role como enum do Postgres (D-15), nao tabela separada: duas roles nao
 * justificam juncao, e um enum numa coluna e tabela do mesmo jeito.
 *
 * Os valores vem de `domain/auth/User.ts` — ha uma unica lista de roles no
 * projeto, e o DDL deriva dela, nao o contrario.
 */
export const userRoleEnum = pgEnum('user_role', ROLES);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('user'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // E-mail e cidadao de primeira classe: unicidade garantida pelo banco, sobre
    // a forma normalizada (minusculas, sem espaco nas bordas).
    uniqueIndex('users_email_unique').on(table.email),
    check('users_email_normalizado', sql`${table.email} = lower(btrim(${table.email}))`),
    // O `\\.` do template literal vira `\.` no SQL gerado: ponto literal, nao
    // "qualquer caractere".
    check(
      'users_email_formato',
      sql`${table.email} ~ '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'`,
    ),
    check('users_password_hash_nao_vazio', sql`length(${table.passwordHash}) > 0`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Guardamos o HASH do token, nunca o token: um dump do banco nao vira
    // sessao valida.
    tokenHash: text('token_hash').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_unique').on(table.tokenHash),
    // Indice para a limpeza das expiradas.
    index('sessions_expires_at_idx').on(table.expiresAt),
    // Listar/derrubar as sessoes de um usuario sem varrer a tabela.
    index('sessions_user_id_idx').on(table.userId),
    check('sessions_expira_depois_de_criada', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

/**
 * Tipos DERIVADOS do schema (AGENTS.md 3.3) — nunca escritos a mao em paralelo
 * ao DDL. A divergencia entre os dois e precisamente o bug que o TypeScript foi
 * adotado para prevenir.
 */
export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
