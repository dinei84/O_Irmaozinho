/**
 * Estreitamento de erro capturado.
 *
 * Em `strict`, o TypeScript tipa a variavel de um `catch` como `unknown`
 * (`useUnknownInCatchVariables`) — o que esta correto, porque `throw` aceita
 * qualquer valor. O codigo do SPA le `error.code` e `error.message` em dezenas
 * de `catch`, sobretudo para traduzir codigo de erro do Firebase para mensagem
 * em portugues.
 *
 * Estes dois auxiliares existem SO para fazer esse estreitamento em um lugar,
 * em vez de repetir o mesmo `typeof`/`in` em cada `catch`. Eles nao mudam
 * comportamento: devolvem exatamente o que `error.code` e `error.message`
 * devolviam quando o valor tinha a propriedade, e `undefined` quando nao tinha
 * — que e o que o acesso a propriedade ja dava em JavaScript.
 *
 * (OS_REFACTOR_002 — introduzido pela troca de linguagem, nao e refatoracao de
 * comportamento.)
 */

/** `error.code` quando existir e for string; `undefined` caso contrario. */
export function errorCode(error: unknown): string | undefined {
    if (typeof error === 'object' && error !== null && 'code' in error) {
        const code = (error as { code?: unknown }).code;
        return typeof code === 'string' ? code : undefined;
    }
    return undefined;
}

/** `error.message` quando existir e for string; `undefined` caso contrario. */
export function errorMessage(error: unknown): string | undefined {
    if (typeof error === 'object' && error !== null && 'message' in error) {
        const message = (error as { message?: unknown }).message;
        return typeof message === 'string' ? message : undefined;
    }
    return undefined;
}
