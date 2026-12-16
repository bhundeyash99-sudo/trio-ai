
import React, {
    createContext,
    useContext,
    useEffect,
    useRef,
    useState
} from 'react';

import {
    onAuthStateChanged,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    signOut,
    sendPasswordResetEmail,
    updateProfile,
    sendEmailVerification,
    setPersistence,
    browserLocalPersistence,
    browserSessionPersistence
} from 'firebase/auth';

import { auth, googleProvider } from '../firebase/firebase.js';
import { api } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const previousUidRef = useRef(null);

    useEffect(() => {
        api.setAuthTokenProvider(async () => {
            if (!auth.currentUser) return null;
            return auth.currentUser.getIdToken();
        });

        getRedirectResult(auth).catch(() => {});

        const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
            const nextUid = currentUser?.uid || null;
            if (previousUidRef.current !== nextUid) {
                api.clearCache();
                previousUidRef.current = nextUid;
            }
            setUser(currentUser);
            setLoading(false);
        });

        return () => {
            unsubscribe();
            api.setAuthTokenProvider(null);
        };
    }, []);

    const signup = async (name, email, password) => {
        const credential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        await updateProfile(credential.user, {
            displayName: name
        });

        await sendEmailVerification(credential.user);
        await credential.user.getIdToken(true);

        return credential.user;
    };

    const login = async (email, password, rememberMe = true) => {
        await setPersistence(
            auth,
            rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const credential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        return credential.user;
    };

    const loginWithGoogle = async () => {
        try {
            const result = await signInWithPopup(auth, googleProvider);
            return result.user;
        } catch (err) {
            if (err?.code === 'auth/popup-blocked') {
                await signInWithRedirect(auth, googleProvider);
                return null;
            }
            throw err;
        }
    };

    const logout = async () => {
        api.clearCache();
        await signOut(auth);
    };

    const resetPassword = async (email) => {
        await sendPasswordResetEmail(auth, email);
    };

    const getIdToken = async () => {
        if (!auth.currentUser) {
            throw new Error('User is not authenticated.');
        }

        return auth.currentUser.getIdToken();
    };

    const value = {
        user,
        loading,
        signup,
        login,
        loginWithGoogle,
        logout,
        resetPassword,
        getIdToken,
        isAuthenticated: Boolean(user)
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error('useAuth must be used inside AuthProvider');
    }

    return context;
}

