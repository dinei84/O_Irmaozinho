# Dockerfile proprio, nao buildpacks (D-09): reproduzivel, e e o que torna o alvo
# de deploy recambiavel — premissa do plano de refatoracao.
#
# Multi-stage: a imagem final nao carrega devDependencies, codigo TypeScript,
# testes nem toolchain de build.
#
# Base `slim` (glibc), nao `alpine`: o @node-rs/argon2 publica binario pre-compilado
# para linux-x64-gnu, e com musl a instalacao cairia em compilacao a partir do
# fonte — build mais lento e mais fragil, por nenhum ganho.

# O npm que acompanha a node:20-slim e o 10.x, e o package-lock.json deste
# projeto foi escrito pelo npm 11. O npm 10 le entradas de dependencia opcional
# por plataforma sem as marcas `optional`/`dev` e tenta instalar binario de
# outra arquitetura (EBADPLATFORM em @esbuild/aix-ppc64). Alinhar o npm ao
# lockfile resolve na origem, em vez de desligar dependencia opcional no escuro.
#
# `node:20-slim` segue sendo a base: nenhuma dependencia de PRODUCAO exige Node
# > 20 (verificado em `engines`); o aviso EBADENGINE do build vem do vitest, que
# nao vai para a imagem final.

# ---------- estagio 1: dependencias de producao ----------
FROM node:20-slim AS deps
WORKDIR /app
RUN npm install -g npm@11
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---------- estagio 2: build ----------
FROM node:20-slim AS build
WORKDIR /app
RUN npm install -g npm@11
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npx tsc -p tsconfig.build.json

# ---------- estagio 3: runtime ----------
FROM node:20-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

# As migrations sao .sql: o tsc nao as copia, e sem elas `db:migrate` nao roda.
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/db/migrations ./dist/db/migrations
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./

# NAO roda como root. A imagem node:20-slim ja traz o usuario `node` (uid 1000);
# usa-lo e mais seguro do que criar um proprio e nao esquecer de nenhuma permissao.
USER node

# Cloud Run injeta PORT; 8080 e o default da plataforma e do config.ts.
EXPOSE 8080

# Sem `npm start`: o npm vira PID 1 e nao repassa SIGTERM ao Node, entao o
# encerramento ordenado do Cloud Run (app.close + sql.end) nunca aconteceria.
CMD ["node", "dist/server.js"]
