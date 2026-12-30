import { Request as ExpressRequest, Response, NextFunction } from 'express';
import { anonymousLimit } from './rateLimit';
import admin from 'firebase-admin';

// Extend Express Request interface to include 'user' property
interface CustomRequest extends ExpressRequest {
    user?: admin.auth.DecodedIdToken;
}

export const authenticateToken = async (req: CustomRequest, res: Response, next: NextFunction): Promise<void> => {
    const reject = (message: string) => anonymousLimit(req, res, error => {
        if (error) return next(error);
        res.status(401).json({ message });
    });
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(' ')[1]; // Expecting "Bearer <token>"

    if (!token) {
        await reject('Unauthorized: No token provided');
        return;
    }

    try {
        const decodedToken = await admin.auth().verifyIdToken(token);
        req.user = decodedToken; // Attach decoded user info to the request object
    } catch (error: unknown) {
        const expired = error instanceof Error && 'code' in error && error.code === 'auth/id-token-expired';
        await reject(expired ? 'Unauthorized: Token expired' : 'Unauthorized: Token verification failed');
        return;
    }
    next();
}; 

// Export authenticateToken as requireAuth for consistency across the codebase
export const requireAuth = authenticateToken; 