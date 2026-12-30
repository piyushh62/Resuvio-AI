import { createContext, useContext } from 'react';
import type { User } from 'firebase/auth';

// Define the shape of the auth context data
interface AuthContextType {
    user: User | null;         // Firebase User object or null
    token: string | null;      // Firebase ID token or null
    isLoading: boolean;        // Loading state for initial auth check
    logout: () => Promise<void>; // Logout function
    // Note: Login/Signup are handled by AuthModal, which calls onAuthSuccess.
    // The context primarily consumes the auth state change.
}

// Create the context with a default value
export const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Custom hook to use the auth context
export const useAuth = (): AuthContextType => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
