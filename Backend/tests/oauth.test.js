import crypto from 'crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import User from '../models/user.models.js';
import redisService from '../service/redis.service.js';

const JWT_SECRET =
    process.env.JWT_SECRET || 'volatile_friday_jwt_secure_secret_key_production_grade_32_chars_ok';

const createPkce = () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    return { verifier, challenge };
};

const extractCookieHeader = (setCookieHeaders = []) => {
    if (!Array.isArray(setCookieHeaders)) return '';
    return setCookieHeaders.map((c) => c.split(';')[0]).join('; ');
};

describe('OAuth 2.0 (Google & GitHub) with PKCE Handoff', () => {
    const originalEnv = { ...process.env };
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        process.env.JWT_SECRET = JWT_SECRET;
        process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
        process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
        process.env.GITHUB_CLIENT_ID = 'test-github-client-id';
        process.env.GITHUB_CLIENT_SECRET = 'test-github-client-secret';
        process.env.OAUTH_REDIRECT_BASE = 'http://localhost:3000';
        process.env.FRONTEND_URL = 'http://localhost:5173';
        redisService.memoryStore.clear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        globalThis.fetch = originalFetch;
        process.env = { ...originalEnv };
        redisService.memoryStore.clear();
    });

    describe('User Model Schema Constraints', () => {
        it('requires password only when no googleId or githubId is present and allows 254-char emails', async () => {
            const oauthUser = new User({
                email: `${'a'.repeat(242)}@example.com`, // 254 chars
                googleId: 'google-sub-123',
            });
            await expect(oauthUser.validate()).resolves.toBeUndefined();

            const plainUserWithoutPassword = new User({
                email: 'plain@example.com',
            });
            await expect(plainUserWithoutPassword.validate()).rejects.toThrow();

            const tooLongEmailUser = new User({
                email: `${'a'.repeat(243)}@example.com`, // 255 chars
                googleId: 'google-sub-456',
            });
            await expect(tooLongEmailUser.validate()).rejects.toThrow();
        });
    });

    describe('OAuth Start & Callback Security', () => {
        it('rejects a missing or mismatched state and clears the httpOnly OAuth cookie', async () => {
            const { challenge } = createPkce();
            const startRes = await request(app).get(
                `/users/oauth/google?challenge=${encodeURIComponent(challenge)}`
            );

            expect(startRes.status).toBe(302);
            const location = new URL(startRes.headers.location);
            expect(location.origin).toBe('https://accounts.google.com');
            expect(location.searchParams.get('scope')).toBe('openid email');
            expect(location.searchParams.get('redirect_uri')).toBe(
                'http://localhost:3000/users/oauth/google/callback'
            );

            const cookieHeader = extractCookieHeader(startRes.headers['set-cookie']);
            expect(cookieHeader).toContain('vf_oauth_tx=');
            expect(startRes.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
            expect(startRes.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);

            // 1. Mismatched state
            const badStateRes = await request(app)
                .get('/users/oauth/google/callback?code=auth123&state=wrong-state-value')
                .set('Cookie', cookieHeader);

            expect(badStateRes.status).toBe(302);
            expect(badStateRes.headers.location).toBe(
                'http://localhost:5173/login?error=invalid_state'
            );
            expect(badStateRes.headers['set-cookie']?.[0]).toMatch(/vf_oauth_tx=;/);

            // 2. Missing state/cookie
            const missingStateRes = await request(app).get(
                '/users/oauth/google/callback?code=auth123'
            );
            expect(missingStateRes.status).toBe(302);
            expect(missingStateRes.headers.location).toBe(
                'http://localhost:5173/login?error=invalid_state'
            );
        });

        it('rejects unverified Google email and GitHub non-primary/unverified emails', async () => {
            // Google unverified email_verified=false
            const { challenge } = createPkce();
            const googleStart = await request(app).get(
                `/users/oauth/google?challenge=${encodeURIComponent(challenge)}`
            );
            const googleState = new URL(googleStart.headers.location).searchParams.get('state');
            const googleCookie = extractCookieHeader(googleStart.headers['set-cookie']);

            const findSpy = vi.spyOn(User, 'findOne');
            const createSpy = vi.spyOn(User, 'create');

            globalThis.fetch = vi.fn(async (url) => {
                if (String(url).includes('oauth2.googleapis.com/token')) {
                    return { ok: true, json: async () => ({ access_token: 'g-access' }) };
                }
                if (String(url).includes('openidconnect.googleapis.com/v1/userinfo')) {
                    return {
                        ok: true,
                        json: async () => ({
                            sub: 'google-999',
                            email: 'unverified@example.com',
                            email_verified: false,
                        }),
                    };
                }
                throw new Error(`Unexpected fetch: ${url}`);
            });

            const googleCb = await request(app)
                .get(
                    `/users/oauth/google/callback?code=g-code&state=${encodeURIComponent(
                        googleState
                    )}`
                )
                .set('Cookie', googleCookie);

            expect(googleCb.status).toBe(302);
            expect(googleCb.headers.location).toBe(
                'http://localhost:5173/login?error=email_unverified'
            );
            expect(findSpy).not.toHaveBeenCalled();
            expect(createSpy).not.toHaveBeenCalled();

            // GitHub: primary email is NOT verified, secondary is verified
            const ghStart = await request(app).get(
                `/users/oauth/github?challenge=${encodeURIComponent(challenge)}`
            );
            const ghState = new URL(ghStart.headers.location).searchParams.get('state');
            const ghCookie = extractCookieHeader(ghStart.headers['set-cookie']);

            globalThis.fetch = vi.fn(async (url) => {
                if (String(url).includes('github.com/login/oauth/access_token')) {
                    return { ok: true, json: async () => ({ access_token: 'gh-access' }) };
                }
                if (String(url) === 'https://api.github.com/user') {
                    return { ok: true, json: async () => ({ id: 424242 }) };
                }
                if (String(url) === 'https://api.github.com/user/emails') {
                    return {
                        ok: true,
                        json: async () => [
                            { email: 'primary-unverified@example.com', primary: true, verified: false },
                            { email: 'secondary-verified@example.com', primary: false, verified: true },
                        ],
                    };
                }
                throw new Error(`Unexpected fetch: ${url}`);
            });

            const ghCb = await request(app)
                .get(
                    `/users/oauth/github/callback?code=gh-code&state=${encodeURIComponent(ghState)}`
                )
                .set('Cookie', ghCookie);

            expect(ghCb.status).toBe(302);
            expect(ghCb.headers.location).toBe(
                'http://localhost:5173/login?error=email_unverified'
            );
            expect(createSpy).not.toHaveBeenCalled();
        });

        it('refuses to link an existing email account and redirects with error=account_exists', async () => {
            const { challenge } = createPkce();
            const startRes = await request(app).get(
                `/users/oauth/google?challenge=${encodeURIComponent(challenge)}`
            );
            const state = new URL(startRes.headers.location).searchParams.get('state');
            const cookie = extractCookieHeader(startRes.headers['set-cookie']);

            globalThis.fetch = vi.fn(async (url) => {
                if (String(url).includes('oauth2.googleapis.com/token')) {
                    return { ok: true, json: async () => ({ access_token: 'g-access' }) };
                }
                return {
                    ok: true,
                    json: async () => ({
                        sub: 'google-new-sub',
                        email: 'existing@example.com',
                        email_verified: true,
                    }),
                };
            });

            vi.spyOn(User, 'findOne').mockImplementation(async (query) => {
                if (query.googleId) return null; // provider ID not linked
                return { _id: '65f1a2b3c4d5e6f7a8b9c999', email: 'existing@example.com' };
            });
            const createSpy = vi.spyOn(User, 'create');

            const cbRes = await request(app)
                .get(`/users/oauth/google/callback?code=g-code&state=${encodeURIComponent(state)}`)
                .set('Cookie', cookie);

            expect(cbRes.status).toBe(302);
            expect(cbRes.headers.location).toBe(
                'http://localhost:5173/login?error=account_exists'
            );
            expect(createSpy).not.toHaveBeenCalled();
        });
    });

    describe('PKCE One-Time Code Handoff & Exchange', () => {
        it('issues a one-time code, rejects wrong verifier, exchanges valid verifier once, and rejects code reuse', async () => {
            const { verifier, challenge } = createPkce();
            const startRes = await request(app).get(
                `/users/oauth/github?challenge=${encodeURIComponent(challenge)}`
            );
            const state = new URL(startRes.headers.location).searchParams.get('state');
            const cookie = extractCookieHeader(startRes.headers['set-cookie']);

            globalThis.fetch = vi.fn(async (url) => {
                if (String(url).includes('github.com/login/oauth/access_token')) {
                    return { ok: true, json: async () => ({ access_token: 'gh-token' }) };
                }
                if (String(url) === 'https://api.github.com/user') {
                    return { ok: true, json: async () => ({ id: 987654 }) };
                }
                if (String(url) === 'https://api.github.com/user/emails') {
                    return {
                        ok: true,
                        json: async () => [
                            { email: 'newdev@example.com', primary: true, verified: true },
                        ],
                    };
                }
                throw new Error(`Unexpected fetch: ${url}`);
            });

            const createdUserId = '65f1a2b3c4d5e6f7a8b9d111';
            const fakeUserDoc = new User({
                _id: createdUserId,
                email: 'newdev@example.com',
                githubId: '987654',
            });

            vi.spyOn(User, 'findOne').mockResolvedValue(null);
            vi.spyOn(User, 'create').mockResolvedValue(fakeUserDoc);
            vi.spyOn(User, 'findById').mockReturnValue({
                select: vi.fn().mockResolvedValue(fakeUserDoc),
            });

            const cbRes = await request(app)
                .get(`/users/oauth/github/callback?code=gh-auth&state=${encodeURIComponent(state)}`)
                .set('Cookie', cookie);

            expect(cbRes.status).toBe(302);
            const cbLoc = new URL(cbRes.headers.location);
            expect(cbLoc.origin).toBe('http://localhost:5173');
            expect(cbLoc.pathname).toBe('/oauth/callback');
            const oneTimeCode = cbLoc.searchParams.get('code');
            expect(oneTimeCode).toBeTruthy();
            expect(cbLoc.searchParams.get('token')).toBeNull();

            // 1. Wrong verifier must fail
            const wrongVerifier = createPkce().verifier;
            const badExchange = await request(app)
                .post('/users/oauth/exchange')
                .send({ code: oneTimeCode, verifier: wrongVerifier });

            expect(badExchange.status).toBe(400);
            expect(badExchange.body.error).toMatch(/invalid code verifier/i);

            // 2. Valid verifier succeeds and never exposes password hash
            const goodExchange = await request(app)
                .post('/users/oauth/exchange')
                .send({ code: oneTimeCode, verifier });

            expect(goodExchange.status).toBe(200);
            expect(goodExchange.body.token).toBeTypeOf('string');
            expect(goodExchange.body.user).toEqual({
                _id: createdUserId,
                email: 'newdev@example.com',
                hasPassword: false,
            });
            expect(goodExchange.body.user.password).toBeUndefined();

            const decoded = jwt.verify(goodExchange.body.token, JWT_SECRET);
            expect(decoded._id).toBe(createdUserId);
            expect(decoded.email).toBe('newdev@example.com');

            // 3. Reusing the same code must fail
            const reuseRes = await request(app)
                .post('/users/oauth/exchange')
                .send({ code: oneTimeCode, verifier });

            expect(reuseRes.status).toBe(401);
            expect(reuseRes.body.error).toMatch(/invalid or has expired/i);
        });
    });

    describe('Profile hasPassword & changePassword guard for OAuth users', () => {
        it('returns hasPassword: false on profile and 400 from change-password when user has no password', async () => {
            const oauthUserId = '65f1a2b3c4d5e6f7a8b9d222';
            const oauthUserDoc = new User({
                _id: oauthUserId,
                email: 'oauth@example.com',
                googleId: 'g-111',
            });
            const token = oauthUserDoc.generateJWT();

            vi.spyOn(User, 'findById').mockReturnValue({
                select: vi.fn().mockResolvedValue(oauthUserDoc),
            });

            const profileRes = await request(app)
                .get('/users/profile')
                .set('Authorization', `Bearer ${token}`);

            expect(profileRes.status).toBe(200);
            expect(profileRes.body.user).toEqual({
                _id: oauthUserId,
                email: 'oauth@example.com',
                hasPassword: false,
            });

            const changeRes = await request(app)
                .put('/users/change-password')
                .set('Authorization', `Bearer ${token}`)
                .send({ currentPassword: 'password123', newPassword: 'newpassword123' });

            expect(changeRes.status).toBe(400);
            expect(changeRes.body.error).toMatch(/google or github/i);
        });
    });
});
