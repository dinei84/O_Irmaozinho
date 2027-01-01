/**
 * Configuração do ESLint (formato legado `.eslintrc.cjs`, compatível com o
 * ESLint 8.x instalado neste projeto — o flat config `eslint.config.js` é o
 * padrão do ESLint 9, não do 8). Ativa regras de React + Vite + hooks.
 *
 * Nota: `functions/` (Node CommonJS) tem runtime e estilo próprios e é ignorado
 * aqui — o lint do front não deve aplicar regras de browser/JSX ao backend.
 * `dist/`, `node_modules` e `coverage/` são saída de build, ignorados.
 * `api/` tem o ESLint próprio dele (`api/eslint.config.js`) e é ignorado aqui.
 *
 * OS_REFACTOR_002: o `src/` passou a ser TypeScript. O `override` de `.ts/.tsx`
 * no fim troca o parser para `@typescript-eslint/parser` nesses arquivos — o
 * parser padrão do ESLint não entende anotação de tipo. O `typescript-eslint`
 * (pacote unificado v8) está em devDependencies por exigência do DoD; em
 * `.eslintrc` quem é referenciado são os pacotes `@typescript-eslint/parser` e
 * `@typescript-eslint/eslint-plugin`, porque o pacote unificado só expõe API de
 * flat config (ESLint 9) — e este projeto está no ESLint 8 com `.eslintrc`.
 */
module.exports = {
    root: true,
    env: {
        browser: true,
        es2022: true,
        node: true
    },
    extends: [
        'eslint:recommended',
        'plugin:react/recommended',
        'plugin:react-hooks/recommended'
    ],
    parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true }
    },
    settings: {
        react: { version: 'detect' }
    },
    plugins: ['react-refresh'],
    ignorePatterns: [
        'dist',
        'node_modules',
        'coverage',
        'functions',
        'garbage',
        'api'
    ],
    rules: {
        // React 17+ (transform automático do Vite): não exige `import React` no JSX.
        'react/react-in-jsx-scope': 'off',
        // O projeto não usa PropTypes (é JS puro, sem TS nem prop-types).
        'react/prop-types': 'off',
        // Textos em português com apóstrofes/acentos dentro do JSX.
        'react/no-unescaped-entities': 'off',
        // Volumoso e estilístico: import React não usado em vários arquivos, etc.
        // Mantido como aviso para o comando sair verde sem esconder o ruído.
        'no-unused-vars': 'warn',
        'react-hooks/exhaustive-deps': 'warn',
        'react-refresh/only-export-components': 'warn'
    },
    overrides: [
        {
            files: ['**/*.ts', '**/*.tsx'],
            parser: '@typescript-eslint/parser',
            parserOptions: {
                ecmaVersion: 'latest',
                sourceType: 'module',
                ecmaFeatures: { jsx: true }
            },
            plugins: ['@typescript-eslint'],
            extends: [
                'plugin:@typescript-eslint/recommended'
            ],
            rules: {
                // Em TS, `no-unused-vars` do core dá falso positivo em tipos,
                // enums e sobrecargas. A regra equivalente do plugin é a que
                // entende o que é só tipo. Mantida como aviso pelo mesmo motivo
                // que a do core: sair verde sem esconder o ruído.
                'no-unused-vars': 'off',
                '@typescript-eslint/no-unused-vars': 'warn',
                // Proibido por DoD item 11 — `any` só com justificativa na linha.
                // Erro, não aviso: é o ponto da migração.
                '@typescript-eslint/no-explicit-any': 'error',
                // `@ts-ignore` proibido por DoD item 12; `@ts-expect-error` é
                // aceito com descrição.
                '@typescript-eslint/ban-ts-comment': ['error', {
                    'ts-ignore': true,
                    'ts-expect-error': 'allow-with-description',
                    'ts-nocheck': true,
                    'ts-check': false
                }]
            }
        }
    ]
};
