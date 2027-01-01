import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
    onAuthStateChanged,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    getIdTokenResult,
    updateProfile
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { isAdmin, getUserRole } from '../lib/roles';
import { createUserProfile, updateLastLogin } from '../services/userService';
import type { IdTokenResult, User, UserCredential } from 'firebase/auth';
import type { Role } from '../lib/roles';

/** Dados extras aceitos no cadastro, alem de e-mail e senha. */
export interface SignupAdditionalData {
    displayName?: string;
    photoURL?: string;
    preferences?: Record<string, unknown>;
}

/** Valor exposto pelo contexto de autenticacao. */
export interface AuthContextValue {
    currentUser: User | null;
    userRole: Role | null;
    isAdmin: boolean;
    refreshToken: () => Promise<IdTokenResult | null>;
    login: (email: string, password: string) => Promise<UserCredential>;
    signup: (
        email: string,
        password: string,
        additionalData?: SignupAdditionalData
    ) => Promise<UserCredential>;
    logout: () => Promise<void>;
}

export interface AuthProviderProps {
    children?: ReactNode;
}

// `createContext()` era chamado sem valor default: `useAuth()` fora do provider
// devolvia `undefined`, e varios consumidores contam com isso (ex.: testes que
// renderizam sem provider). O tipo declara essa possibilidade em vez de
// esconde-la, e o comportamento em runtime e identico ao anterior.
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const useAuth = (): AuthContextValue | undefined => {
    return useContext(AuthContext);
};

export const AuthProvider = ({ children }: AuthProviderProps) => {
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [userRole, setUserRole] = useState<Role | null>(null);
    const [loading, setLoading] = useState(true);

    async function login(email: string, password: string): Promise<UserCredential> {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        await refreshUserToken(userCredential.user);
        updateLastLogin(userCredential.user.uid).catch(() => {});
        return userCredential;
    }

    async function signup(
        email: string,
        password: string,
        additionalData: SignupAdditionalData = {}
    ): Promise<UserCredential> {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        // Grava o nome no perfil do Auth (não só no Firestore): assim ele entra no
        // ID token como claim `name`, e as rules de comentários conseguem verificar
        // que o autor é quem diz ser, em vez de confiar num nome vindo do cliente (V-08).
        const displayName = (additionalData.displayName || '').trim();
        if (displayName) {
            await updateProfile(user, { displayName });
        }

        await createUserProfile(user.uid, {
            email: user.email,
            emailVerified: user.emailVerified,
            displayName: additionalData.displayName || user.displayName || '',
            photoURL: additionalData.photoURL || user.photoURL || '',
            preferences: additionalData.preferences || {},
        });

        await refreshUserToken(user);
        
        return userCredential;
    }

    function logout(): Promise<void> {
        setUserRole(null);
        return signOut(auth);
    }

    async function refreshUserToken(user: User | null): Promise<IdTokenResult | null> {
        if (!user) return null;
        
        try {
            const tokenResult = await getIdTokenResult(user, true);
            // `claims` e um mapa aberto (ParsedToken). Como em `lib/roles`, so
            // 'admin' e reconhecido; qualquer outro valor ja caia em 'user'.
            const role: Role = tokenResult.claims.role === 'admin' ? 'admin' : 'user';
            setUserRole(role);
            return tokenResult;
        } catch (error) {
            console.error('Erro ao obter token:', error);
            setUserRole('user');
            return null;
        }
    }

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
                await refreshUserToken(user);
            } else {
                setUserRole(null);
            }
            
            setCurrentUser(user);
            setLoading(false);
        });

        return unsubscribe;
    }, []);

    const value: AuthContextValue = {
        currentUser,
        userRole,
        isAdmin: userRole === 'admin',
        refreshToken: () => refreshUserToken(currentUser),
        login,
        signup,
        logout
    };

    return (
        <AuthContext.Provider value={value}>
            {!loading && children}
        </AuthContext.Provider>
    );
};
