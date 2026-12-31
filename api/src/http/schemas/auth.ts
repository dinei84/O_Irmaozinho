/**
 * Validacao de entrada das rotas de autenticacao (AGENTS.md 3.1, D-13).
 *
 * Validar NO LIMITE: o use-case pode assumir que recebeu dado valido.
 */

import { z } from 'zod';

/** Teto de senha: argon2id aceita entradas enormes, e hashear 1 MB e um DoS barato. */
const MAX_PASSWORD_LENGTH = 200;
const MIN_PASSWORD_LENGTH = 12;

export const loginBodySchema = z.object({
  // `trim()` antes da validacao: espaco nas bordas e erro de digitacao do
  // usuario, nao e-mail invalido. A normalizacao para minusculas acontece no
  // dominio (`normalizeEmail`), que e o mesmo ponto usado pela unicidade.
  email: z.string().trim().pipe(z.email({ error: 'E-mail invalido' }).max(254)),
  password: z.string().min(1, 'Senha obrigatoria').max(MAX_PASSWORD_LENGTH),
});

export type LoginBody = z.infer<typeof loginBodySchema>;

/**
 * Regra de senha usada no cadastro e no seed — mais exigente que a do login, que
 * so precisa aceitar o que ja existe no banco.
 */
export const senhaForteSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `A senha precisa de ao menos ${String(MIN_PASSWORD_LENGTH)} caracteres`)
  .max(MAX_PASSWORD_LENGTH);
