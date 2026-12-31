import { allowedOrigins } from './config/origins';
import express, { Express, Request, Response } from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
// Firebase admin import might not be needed here anymore if init is handled elsewhere
// import admin from 'firebase-admin'; 

// Import routes
import authRoutes from './routes/auth.routes';
import resumeRoutes from './routes/resume.routes'; // Import resume routes
import builderRoutes from './routes/builder.routes'; // Import builder routes
import matchRoutes from './routes/match.routes'; // Import match routes
import tipsRoutes from './routes/tips.routes'; // Import tips routes
import coverLetterRoutes from './routes/coverLetter.routes'; // Import the new routes
import activityRoutes from './routes/activity.routes'; // Import activity routes
import creditRoutes from './routes/credit.routes'; // Import credit/usage routes
import paymentRoutes from './routes/payment.routes'; // Import payment routes

dotenv.config(); // Load environment variables from .env file

// --- Firebase Admin SDK Initialization REMOVED (handled in config/firebase.config.ts) ---
// try { ... } catch { ... } block removed
// ------------------------------------------------------------------------------------

const app: Express = express();
const port = process.env.PORT || 3001; // Default to 3001 if PORT not in .env

// Behind a proxy, set TRUST_PROXY to the number of proxy hops so rate limits are per client.
const proxyHops = Number(process.env.TRUST_PROXY);
if (proxyHops > 0) app.set('trust proxy', proxyHops);

// Middleware
app.use(cors({
    origin: allowedOrigins(process.env.FRONTEND_URL, process.env.ADDITIONAL_FRONTEND_ORIGINS),
    exposedHeaders: ['Retry-After'],
    credentials: true, // Optional: If you need to send cookies or authorization headers
}));
app.use(express.json({ limit: '2mb' })); // Parse JSON request bodies (increased limit for large HTML payloads)
app.use(express.urlencoded({ limit: '2mb', extended: true })); // Parse URL-encoded request bodies

// API Routes
app.use('/api/auth', authRoutes); // Use auth routes under /api/auth
app.use('/api/resumes', resumeRoutes); // Use resume routes under /api/resumes
app.use('/api/builder', builderRoutes); // Use builder routes under /api/builder
app.use('/api/match', matchRoutes); // Use match routes under /api/match
app.use('/api/tips', tipsRoutes); // Use tips routes under /api/tips
app.use('/api/cover-letter', coverLetterRoutes); // Use the new routes
app.use('/api/activity', activityRoutes); // Use activity routes
app.use('/api/credits', creditRoutes); // Use credit/usage routes
app.use('/api/payments', paymentRoutes); // Use payment routes

// Basic route
app.get('/', (req: Request, res: Response) => {
    res.send('AI Resume Pro Backend is running!');
});

// Start the server only if running directly (not imported as a module)
if (require.main === module) {
    app.listen(port, () => {
        console.log(`[server]: Server is running at http://localhost:${port}`);
    });
}

export default app; // Export the app instance for testing