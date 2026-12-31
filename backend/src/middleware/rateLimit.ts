import { rateLimit } from 'express-rate-limit';

// Shared across routes within one server process. Keep Express's default IP
// handling unless the deployment has an explicitly trusted reverse proxy.
const options = {
    windowMs: 60_000,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
} as const;

export const apiLimit = rateLimit({ ...options, limit: 120 });
// Bound token verification separately from the per-user processing quota.
export const verificationLimit = rateLimit({ ...options, limit: 120 });
export const authLimit = rateLimit({ ...options, limit: 10 });
export const anonymousLimit = rateLimit({ ...options, limit: 20 });
export const processingLimit = rateLimit({
    ...options,
    limit: 20,
    // Only mounted after Firebase has verified the user.
    keyGenerator: req => (req as typeof req & { user: { uid: string } }).user.uid,
});
