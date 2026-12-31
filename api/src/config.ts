/**
 * Configuracao da API — validada no arranque, com Zod (D-13).
 *
 * Falhar aqui, alto e cedo, e melhor do que subir com `DATABASE_URL` indefinida
 * e descobrir na primeira requisicao. Nenhum segredo tem valor default: em
 * producao eles vem do GCP Secret Manager, montados no Cloud Run (AGENTS.md 4.2).
 */

import { z } from 'zod';

/**
 * Porta do Supavisor em TRANSACTION MODE. A API conecta por ela e so por ela
 * (AGENTS.md 3.5 / D-05).
 *
 * Por que nao a porta de conexao direta do Postgres (5432): o Cloud Run escala
 * horizontalmente e cada instancia abrindo conexao direta esgota o limite de
 * conexoes do banco. O sintoma so aparece sob carga, como erro intermitente —
 * por isso isto e regra de codigo validada no arranque, nao recomendacao de
 * operacao. Esta e a unica ocorrencia desse numero no projeto, e e explicativa.
 */
export const SUPAVISOR_TRANSACTION_PORT = 6543;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  /** Cloud Run injeta PORT; 8080 e o default da plataforma. */
  PORT: z.coerce.number().int().min(1).max(65_535).default(8080),

  HOST: z.string().min(1).default('0.0.0.0'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL e obrigatoria'),

  /** Teto de conexoes por instancia. Baixo de proposito: ver AGENTS.md 3.5. */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),

  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),

  /**
   * `Secure` no cookie de sessao. Default `true`: desligar e decisao explicita,
   * so para desenvolvimento local em http.
   */
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),

  /** Tentativas de login por janela, por IP (forca bruta). */
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(5),
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
});

export type AppConfig = Readonly<z.infer<typeof envSchema>> & {
  readonly sessionTtlSeconds: number;
};

/**
 * Garante que a URL aponta para o pooler em transaction mode.
 *
 * Checagem de porta, nao de hostname: um tunel ou um Postgres local de teste
 * tambem precisa escutar na porta do pooler, para que a mesma regra valha em
 * todo ambiente e nao exista "excecao de desenvolvimento" que depois vaze para
 * producao.
 */
export function assertPooledConnection(databaseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL nao e uma URL valida');
  }

  if (parsed.port !== String(SUPAVISOR_TRANSACTION_PORT)) {
    throw new Error(
      `DATABASE_URL deve usar a porta ${String(SUPAVISOR_TRANSACTION_PORT)} ` +
        '(Supavisor em transaction mode, AGENTS.md 3.5). ' +
        `Porta encontrada: ${parsed.port === '' ? '(ausente)' : parsed.port}.`,
    );
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    const detalhes = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuracao invalida — ${detalhes}`);
  }

  assertPooledConnection(parsed.data.DATABASE_URL);

  return {
    ...parsed.data,
    sessionTtlSeconds: parsed.data.SESSION_TTL_HOURS * 3600,
  };
}
