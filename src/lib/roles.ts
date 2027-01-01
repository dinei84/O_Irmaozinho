import { getIdTokenResult } from 'firebase/auth';
import type { User } from 'firebase/auth';

/**
 * Role do usuario. Na stack legada vem de custom claim do token; na arquitetura
 * alvo passa a vir de tabela (`AGENTS.md` §4.3). Aqui so se le o que existe hoje.
 */
export type Role = 'admin' | 'user';

export async function isAdmin(user: User | null | undefined): Promise<boolean> {
    if (!user) return false;
    
    try {
        const tokenResult = await getIdTokenResult(user, false);
        return tokenResult.claims.role === 'admin';
    } catch (error) {
        console.error('Erro ao verificar role:', error);
        return false;
    }
}

export async function getUserRole(user: User | null | undefined): Promise<Role | null> {
    if (!user) return null;
    
    try {
        const tokenResult = await getIdTokenResult(user, false);
        // `claims` e um mapa aberto (ParsedToken); so 'admin' e reconhecido como
        // role privilegiada, qualquer outro valor cai em 'user', como antes.
        return tokenResult.claims.role === 'admin' ? 'admin' : 'user';
    } catch (error) {
        console.error('Erro ao obter role:', error);
        return 'user';
    }
}

export async function canAccessAdmin(user: User | null | undefined): Promise<boolean> {
    return await isAdmin(user);
}

