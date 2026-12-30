import React, { useState, useEffect, ReactNode } from 'react';
import { auth } from '@/lib/firebase'; // Import initialized Firebase auth
import { User, onAuthStateChanged, signOut, getIdToken } from 'firebase/auth';

import { AuthContext } from './AuthContext';

// Create the provider component
interface AuthProviderProps {
    children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true); // Start loading until initial check is done

    // Try to restore token from localStorage on mount
    useEffect(() => {
        const storedToken = localStorage.getItem('firebaseIdToken');
        if (storedToken) {
            console.log('[AuthContext] Token found in localStorage on init');
            setToken(storedToken);
            // Note: We still wait for onAuthStateChanged to set the user object
        }
    }, []);

    useEffect(() => {
        // Subscribe to Firebase auth state changes
        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
            console.log('[AuthContext] Auth state changed:', firebaseUser?.uid);
            if (firebaseUser) {
                // User is signed in
                setUser(firebaseUser);
                try {
                    const idToken = await getIdToken(firebaseUser, true); // Force refresh token
                    setToken(idToken);
                    // Store token in localStorage for persistence across refreshes
                    localStorage.setItem('firebaseIdToken', idToken);
                    console.log('[AuthContext] Token set and stored in localStorage');
                } catch (error) {
                    console.error('[AuthContext] Error getting ID token:', error);
                    setToken(null);
                    localStorage.removeItem('firebaseIdToken');
                }
            } else {
                // User is signed out
                setUser(null);
                setToken(null);
                localStorage.removeItem('firebaseIdToken');
                console.log('[AuthContext] User signed out, token removed from state and localStorage');
            }
            setIsLoading(false); // Initial check complete
        });

        // Cleanup subscription on unmount
        return () => unsubscribe();
    }, []);

    // Set up token refresh interval (e.g., every 55 minutes - Firebase tokens expire after 1 hour)
    useEffect(() => {
        if (!user) return; // Only set up refresh for authenticated users

        const REFRESH_INTERVAL = 55 * 60 * 1000; // 55 minutes in milliseconds

        const intervalId = setInterval(async () => {
            try {
                console.log('[AuthContext] Refreshing Firebase ID token');
                const freshToken = await getIdToken(user, true); // Force token refresh
                setToken(freshToken);
                localStorage.setItem('firebaseIdToken', freshToken);
                console.log('[AuthContext] Token refreshed successfully');
            } catch (error) {
                console.error('[AuthContext] Failed to refresh token:', error);
            }
        }, REFRESH_INTERVAL);

        return () => clearInterval(intervalId);
    }, [user]);

    // Logout function
    const logout = async () => {
        console.log('[AuthContext] Logging out...');
        try {
            await signOut(auth);
            // State updates (user, token) will be handled by the onAuthStateChanged listener
            // Explicitly clear storage on logout action
            localStorage.removeItem('firebaseIdToken');
            // Force state update for immediate UI response
            setUser(null);
            setToken(null);
        } catch (error) {
            console.error('[AuthContext] Error signing out:', error);
            // Handle logout error (e.g., show toast)
        }
    };

    // Value provided to consuming components
    const value = {
        user,
        token,
        isLoading,
        logout,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};
