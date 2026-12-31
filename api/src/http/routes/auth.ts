/**
 * Rotas de autenticacao.
 *
 * Toda rota declara `config.authorize` (AGENTS.md 4.1). Ver a tabela de
 * autorizacao no relatorio de execucao desta OS.
 */

import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config.js';
import type { GetCurrentUser } from '../../usecases/auth/GetCurrentUser.js';
import type { LoginUser } from '../../usecases/auth/LoginUser.js';
import type { LogoutUser } from '../../usecases/auth/LogoutUser.js';
import { AUTENTICADO, PUBLICO, SESSION_COOKIE_NAME } from '../plugins/authorization.js';
import { loginBodySchema } from '../schemas/auth.js';

export interface AuthRoutesDeps {
  readonly login: LoginUser;
  readonly logout: LogoutUser;
  readonly currentUser: GetCurrentUser;
  readonly config: AppConfig;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { config } = deps;

  /**
   * Atributos do cookie de sessao (D-14):
   *  - httpOnly: JavaScript da pagina nao le o token. Fecha roubo de sessao por XSS.
   *  - secure:   so trafega em https (desligavel so em dev local, por env explicita).
   *  - sameSite 'lax': o SPA e a API ficam na MESMA origem (/api/** via rewrite do
   *    Hosting, D-12), entao 'lax' nao atrapalha nada e corta CSRF de requisicao
   *    cross-site com metodo inseguro.
   *  - path '/': a API inteira vive sob a mesma origem.
   */
  const cookieOptions = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
  } as const;

  app.post(
    '/api/auth/login',
    {
      config: {
        authorize: PUBLICO,
        // Rate limit SO nesta rota: e a unica que aceita tentativa de
        // adivinhacao de credencial. Por IP e por janela; o 429 e traduzido
        // pelo handler unico de erro.
        rateLimit: {
          max: config.LOGIN_RATE_LIMIT_MAX,
          timeWindow: config.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
        },
      },
    },
    async (request, reply) => {
      const body = loginBodySchema.parse(request.body);

      const result = await deps.login.execute(body);

      return reply
        .setCookie(SESSION_COOKIE_NAME, result.token, {
          ...cookieOptions,
          expires: result.expiresAt,
        })
        .status(200)
        .send({ user: result.user });
    },
  );

  app.post(
    '/api/auth/logout',
    { config: { authorize: AUTENTICADO } },
    async (request, reply) => {
      // Invalida no BANCO, nao so o cookie.
      await deps.logout.execute(request.cookies[SESSION_COOKIE_NAME]);

      return reply.clearCookie(SESSION_COOKIE_NAME, cookieOptions).status(204).send();
    },
  );

  app.get('/api/auth/me', { config: { authorize: AUTENTICADO } }, async (request, reply) => {
    // `request.auth` existe por garantia do middleware: AUTENTICADO ja barrou o
    // anonimo antes de chegar aqui.
    const actor = request.auth;
    if (actor === undefined) {
      throw new Error('invariante: rota AUTENTICADO sem ator resolvido');
    }

    const user = await deps.currentUser.execute(actor.userId);

    return reply.status(200).send({ user });
  });
}
