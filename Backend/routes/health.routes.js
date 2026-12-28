import { Router } from 'express';
import mongoose from 'mongoose';
import { getSystemHealth } from '../service/health.service.js';

const router = Router();

const MONGO_STATE_MAP = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
};

router.get('/', (req, res) => {
    const mongoState = mongoose.connection.readyState;
    const isDbConnected = mongoState === 1;
    const dbState = MONGO_STATE_MAP[mongoState] || 'unknown';
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction) {
        return res.status(isDbConnected ? 200 : 503).json({
            status: isDbConnected ? 'healthy' : 'degraded',
            db: dbState,
            database: dbState,
            readyState: mongoState,
        });
    }

    const health = getSystemHealth();
    const statusCode = health.status === 'healthy' ? 200 : 503;
    return res.status(statusCode).json({
        ...health,
        db: dbState,
        database: dbState,
        readyState: mongoState,
    });
});

router.get('/ping', (req, res) => {
    res.status(200).json({ pong: true, time: Date.now() });
});

router.get('/ready', (req, res) => {
    const isDbConnected = mongoose.connection.readyState === 1;
    if (isDbConnected) {
        return res.status(200).json({ ready: true, db: 'connected' });
    }
    return res.status(503).json({ ready: false, db: 'disconnected' });
});

export default router;
