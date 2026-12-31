import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['src/test/globalSetup.ts'],
    setupFiles: ['src/test/setup.ts'],
    // Os testes de integracao compartilham um unico banco Postgres real
    // (AGENTS.md 5.3: nunca mock de banco em teste de autorizacao).
    // Arquivos em paralelo truncariam tabelas um do outro.
    fileParallelism: false,
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
