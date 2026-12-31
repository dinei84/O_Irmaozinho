/**
 * Usuario — entidade de dominio pura. Sem SQL, sem HTTP, sem infra.
 *
 * `Role` vive em tabela (enum do Postgres, D-15) e e verificada pela API a cada
 * requisicao (AGENTS.md 4.3) — nunca em custom claim de token.
 */

export const ROLES = ['admin', 'user'] as const;

export type Role = (typeof ROLES)[number];

/** O default implicito de todo usuario novo. */
export const DEFAULT_ROLE: Role = 'user';

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/**
 * Usuario como o dominio o conhece. Repare que `passwordHash` NAO esta aqui:
 * nenhum use-case alem da autenticacao precisa dele, e mante-lo fora desta
 * forma e o que impede que ele vaze por acidente numa resposta HTTP.
 */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly role: Role;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Usuario + credencial, usado exclusivamente pelo fluxo de login. */
export interface UserWithCredential extends User {
  readonly passwordHash: string;
}

/** Projeta a forma publica, descartando a credencial. */
export function toPublicUser(user: UserWithCredential | User): User {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Normaliza e-mail para comparacao e persistencia.
 * E-mail e cidadao de primeira classe: a unicidade no banco e sobre esta forma.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
