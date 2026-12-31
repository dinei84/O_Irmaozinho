import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: ['dist/**', 'node_modules/**', 'src/db/migrations/**'],
  },
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          // O proprio arquivo de config nao esta no tsconfig do projeto.
          allowDefaultProject: ['eslint.config.js'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // O dominio nao pode importar infraestrutura (AGENTS.md 2.2).
      // A seta aponta sempre para dentro.
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/adapters/**', '**/http/**', '**/db/**'],
              message:
                'domain/ e ports/ nao podem importar de adapters/, http/ ou db/ (AGENTS.md 2.2).',
            },
          ],
        },
      ],
    },
  },
  {
    // A restricao acima vale so para dentro de domain/ e ports/.
    files: ['src/adapters/**/*.ts', 'src/http/**/*.ts', 'src/db/**/*.ts', 'src/usecases/**/*.ts', 'src/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': 'off',
    },
  },
  {
    files: ['src/**/__tests__/**/*.ts', 'src/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
);
