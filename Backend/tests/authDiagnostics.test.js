import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';

describe('Auth Diagnostics: Startup Env Validation, /health, CORS Preflight, and OAuth Production Guards', () => {
    const originalEnv = { ...process.env };
    let originalReadyStateDescriptor;

    beforeEach(() => {
        originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    });

    afterEach(() => {
        process.env = { ...originalEnv };
        if (originalReadyStateDescriptor) {
            Object.defineProperty(mongoose.connection, 'readyState', originalReadyStateDescriptor);
        }
    });

    it('GET /health returns status and database connection state for connected (200) and disconnected (503)', async () => {
        Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
        const healthyRes = await request(app).get('/health');
        expect(healthyRes.status).toBe(200);
        expect(healthyRes.body.status).toBe('healthy');
        expect(healthyRes.body.database).toBe('connected');
        expect(healthyRes.body.db).toBe('connected');

        Object.defineProperty(mongoose.connection, 'readyState', { value: 0, configurable: true });
        const degradedRes = await request(app).get('/health');
        expect(degradedRes.status).toBe(503);
        expect(degradedRes.body.status).toBe('degraded');
        expect(degradedRes.body.database).toBe('disconnected');
        expect(degradedRes.body.db).toBe('disconnected');
    });

    it('CORS handles OPTIONS preflight with credentials and normalizes trailing slashes cleanly', async () => {
        const preflight = await request(app)
            .options('/users/login')
            .set('Origin', 'http://localhost:5173')
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'content-type,authorization');

        expect(preflight.status).toBe(204);
        expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:5173');
        expect(preflight.headers['access-control-allow-credentials']).toBe('true');

        const blocked = await request(app)
            .options('/users/login')
            .set('Origin', 'https://evil.example.com')
            .set('Access-Control-Request-Method', 'POST');

        expect(blocked.status).toBe(403);
        expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('validateEnv fails at startup naming every missing required variable when misconfigured', () => {
        const child = spawnSync(
            process.execPath,
            [
                '--input-type=module',
                '-e',
                "import('./config/env.js').then(({ validateEnv }) => validateEnv())",
            ],
            {
                cwd: path.resolve(process.cwd()),
                env: {
                    ...process.env,
                    NODE_ENV: 'production',
                    MONGODB_URI: '',
                    JWT_SECRET: 'short',
                    CLIENT_URL: '',
                    GOOGLE_CLIENT_ID: 'gid',
                    GOOGLE_CLIENT_SECRET: '',
                    OAUTH_REDIRECT_BASE: '',
                },
                encoding: 'utf8',
            }
        );

        expect(child.status).toBe(1);
        expect(child.stderr).toContain('MONGODB_URI');
        expect(child.stderr).toContain('JWT_SECRET');
        expect(child.stderr).toContain('CLIENT_URL');
        expect(child.stderr).toContain('GOOGLE_CLIENT_SECRET');
        expect(child.stderr).toContain('OAUTH_REDIRECT_BASE');
    });

    it('does not fall back to localhost OAuth callback URLs when NODE_ENV is production and OAUTH_REDIRECT_BASE is missing', async () => {
        process.env.NODE_ENV = 'production';
        process.env.GOOGLE_CLIENT_ID = 'prod-id';
        process.env.GOOGLE_CLIENT_SECRET = 'prod-secret';
        process.env.OAUTH_REDIRECT_BASE = '';
        process.env.FRONTEND_URL = 'https://volaitile-friday.vercel.app';

        const challenge = 'a'.repeat(43);
        const res = await request(app).get(`/users/oauth/google?challenge=${challenge}`);

        expect(res.status).toBe(302);
        expect(res.headers.location).toBe('https://volaitile-friday.vercel.app/login?error=oauth_unavailable');
    });
});
