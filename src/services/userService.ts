import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Campos de perfil gravados em `users`. Frouxo de proposito: o shape vem do
 * formulario de cadastro e do provedor de auth, nao de um schema.
 */
export type UserProfileData = Record<string, unknown>;

export async function createUserProfile(userId: string, userData: UserProfileData): Promise<void> {
    try {
        const userRef = doc(db, 'users', userId);

        await setDoc(userRef, {
            ...userData,
            role: 'user',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp()
        });
    } catch (error) {
        console.error('Erro ao criar perfil de usuário:', error);
        throw error;
    }
}

export async function updateLastLogin(userId: string): Promise<void> {
    try {
        const userRef = doc(db, 'users', userId);
        await setDoc(userRef, {
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        }, { merge: true });
    } catch (error) {
        console.warn('Erro ao atualizar último login:', error);
    }
}

export async function updateUserProfile(userId: string, updates: UserProfileData): Promise<void> {
    try {
        const userRef = doc(db, 'users', userId);
        await updateDoc(userRef, {
            ...updates,
            updatedAt: serverTimestamp()
        });
    } catch (error) {
        console.error('Erro ao atualizar perfil:', error);
        throw error;
    }
}

