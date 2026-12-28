import './config/env.js';
import { getAllowedOrigins, normalizeSingleUrl } from './config/env.js';
import express from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import cors from 'cors';

import connect from './db/db.js';
import userRoutes from './routes/user.routes.js';
import projectRoutes from './routes/project.routes.js';
import aiRoutes from './routes/ai.routes.js';
import toolRoutes from './routes/tool.routes.js';
import healthRoutes from './routes/health.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';

if (process.env.NODE_ENV !== 'test') {
    connect();
}

const app = express();

// Parse TRUST_PROXY: "true" → true, "false" → false, numeric string → number, else raw value
const _rawProxy = process.env.TRUST_PROXY;
const _trustProxy = _rawProxy === 'true' ? true
    : _rawProxy === 'false' ? false
    : _rawProxy !== undefined && !isNaN(Number(_rawProxy)) ? Number(_rawProxy)
    : 1; // default: single reverse proxy
app.set('trust proxy', _trustProxy);

app.use(
    helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
);

app.use(
    compression({
        filter: (req, res) => {
            if (
                req.path.endsWith('/stream') ||
                req.headers.accept?.includes('text/event-stream')
            ) {
                return false;
            }
            return compression.filter(req, res);
        },
    })
);

const allowedOrigins = getAllowedOrigins();

// In non-production, always allow the local dev server
if (process.env.NODE_ENV !== 'production' && !allowedOrigins.includes('http://localhost:5173')) {
    allowedOrigins.push('http://localhost:5173');
}

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin) return callback(null, true);
            const normalizedOrigin = normalizeSingleUrl(origin);
            if (allowedOrigins.includes(normalizedOrigin)) {
                return callback(null, true);
            }
            const corsError = new Error(`Origin ${origin} not allowed by CORS`);
            corsError.status = 403;
            return callback(corsError);
        },
        credentials: true,
        methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        optionsSuccessStatus: 204,
    })
);

app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => {
        if (process.env.NODE_ENV === 'test') return true;
        // Do not rate-limit health check endpoints or Socket.IO handshake/polling requests
        return req.path.startsWith('/health') || req.path.startsWith('/socket.io');
    },
    message: { error: 'Too many requests, please try again later.' },
});
app.use(globalLimiter);

// Route-specific body parsers registered before the global 10kb parser
app.use('/projects/:projectId/files', express.json({ limit: '256kb' }));
app.use(
    ['/ai/chat/stream', '/ai/assist/stream', '/ai/review/structured', '/ai/plan-edits', '/ai/apply-edits'],
    express.json({ limit: '256kb' })
);
app.use(['/ai/generate-code', '/ai/review'], express.json({ limit: '32kb' }));
app.use(express.json({ limit: '10kb' }));

// Sanitize MongoDB operator keys ($, .) and prototype pollution keys in req.body / req.query
// while preserving newlines, tabs, and $ characters inside legitimate source-code strings.
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const sanitizeNoSqlValue = (value, depth = 0) => {
    if (depth > 32) return undefined;
    if (typeof value === 'string') {
        return value.replace(/\u0000/g, '');
    }
    if (Array.isArray(value)) {
        return value.map((item) => sanitizeNoSqlValue(item, depth + 1));
    }
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            const cleanKey = String(k).replace(/[\$\u0000-\u001F\u007F-\u009F.]/g, '');
            if (!cleanKey || DANGEROUS_KEYS.has(cleanKey) || DANGEROUS_KEYS.has(k)) {
                continue;
            }
            const sanitizedVal = sanitizeNoSqlValue(v, depth + 1);
            if (sanitizedVal !== undefined) {
                out[cleanKey] = sanitizedVal;
            }
        }
        return out;
    }
    return value;
};

app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
        req.body = sanitizeNoSqlValue(req.body);
    }
    if (req.query && typeof req.query === 'object') {
        const sanitizedQuery = sanitizeNoSqlValue(req.query);
        Object.defineProperty(req, 'query', {
            value: sanitizedQuery,
            writable: true,
            enumerable: true,
            configurable: true,
        });
    }
    next();
});

// Service API Routes
app.use('/health', healthRoutes);
app.use('/projects', projectRoutes);
app.use('/users', userRoutes);
app.use('/ai', aiRoutes);
app.use('/tools', toolRoutes);
app.use('/dashboard', dashboardRoutes);

app.get('/', (req, res) => {
    res.json({
        message: 'Volaitile Friday Backend API is operational',
        version: '1.1.0',
        services: ['/health', '/users', '/projects', '/ai', '/tools', '/dashboard'],
    });
});

// 404 handler returning JSON
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});

// Central error handler returning JSON
app.use((err, req, res, next) => {
    if (err.message && err.message.includes('not allowed by CORS')) {
        return res.status(403).json({ error: err.message });
    }
    console.error('Unhandled application error:', err);
    const status = err.status || err.statusCode || 500;
    if (status >= 500 && process.env.NODE_ENV === 'production') {
        return res.status(status).json({
            error: 'Internal server error',
        });
    }
    return res.status(status).json({
        error: err.message || 'Internal server error',
    });
});

export default app;