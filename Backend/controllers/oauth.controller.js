import crypto from 'crypto';
import { validationResult } from 'express-validator';
import userModel from '../models/user.models.js';
import redisService from '../service/redis.service.js';
import { getFrontendUrl, getRedirectBase } from '../config/env.js';

const ALLOWED_PROVIDERS = new Set(['google', 'github']);
const OAUTH_COOKIE_NAME = 'vf_oauth_tx';
const OAUTH_CODE_PREFIX = 'oauth:code:';
const OAUTH_CODE_TTL_SECONDS = 60;
const OAUTH_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;

const getBaseCookieOptions = () => ({
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/users/oauth',
});

const parseCookies = (cookieHeader = '') => {
    const out = {};
    if (!cookieHeader || typeof cookieHeader !== 'string') return out;
    for (const pair of cookieHeader.split(';')) {
        const idx = pair.indexOf('=');
        if (idx <= 0) continue;
        const key = pair.slice(0, idx).trim();
        const rawVal = pair.slice(idx + 1).trim();
        if (!key) continue;
        try {
            out[key] = decodeURIComponent(rawVal);
        } catch {
            out[key] = rawVal;
        }
    }
    return out;
};

const constantTimeEqual = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

const redirectLoginError = (res, shortCode) => {
    const frontendUrl = getFrontendUrl();
    if (!frontendUrl) {
        return res.status(500).json({ error: 'FRONTEND_URL is not configured on the server.' });
    }
    return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(shortCode)}`);
};

const getProviderCredentials = (provider) => {
    if (provider === 'google') {
        return {
            clientId: process.env.GOOGLE_CLIENT_ID || '',
            clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
        };
    }
    if (provider === 'github') {
        return {
            clientId: process.env.GITHUB_CLIENT_ID || '',
            clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
        };
    }
    return { clientId: '', clientSecret: '' };
};

const fetchGoogleIdentity = async ({ code, clientId, clientSecret, redirectUri }) => {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
        },
        body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
        }),
    });

    if (!tokenRes.ok) {
        return { error: 'token_exchange_failed' };
    }

    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) {
        return { error: 'token_exchange_failed' };
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            Accept: 'application/json',
        },
    });

    if (!profileRes.ok) {
        return { error: 'profile_fetch_failed' };
    }

    const profile = await profileRes.json();
    if (!profile?.sub || typeof profile.email !== 'string' || profile.email_verified !== true) {
        return { error: 'email_unverified' };
    }

    return {
        providerId: String(profile.sub),
        email: profile.email.trim().toLowerCase(),
    };
};

const fetchGitHubIdentity = async ({ code, clientId, clientSecret, redirectUri }) => {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: redirectUri,
        }),
    });

    if (!tokenRes.ok) {
        return { error: 'token_exchange_failed' };
    }

    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) {
        return { error: 'token_exchange_failed' };
    }

    const headers = {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Volaitile-Friday',
    };

    const [userRes, emailsRes] = await Promise.all([
        fetch('https://api.github.com/user', { headers }),
        fetch('https://api.github.com/user/emails', { headers }),
    ]);

    if (!userRes.ok || !emailsRes.ok) {
        return { error: 'profile_fetch_failed' };
    }

    const ghUser = await userRes.json();
    const emails = await emailsRes.json();

    if (ghUser?.id === undefined || ghUser?.id === null || !Array.isArray(emails)) {
        return { error: 'profile_fetch_failed' };
    }

    const primaryVerified = emails.find(
        (entry) => entry && entry.primary === true && entry.verified === true && typeof entry.email === 'string'
    );

    if (!primaryVerified) {
        return { error: 'email_unverified' };
    }

    return {
        providerId: String(ghUser.id),
        email: primaryVerified.email.trim().toLowerCase(),
    };
};

export const oauthStartController = async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!ALLOWED_PROVIDERS.has(provider)) {
        return res.status(400).json({ error: 'Unsupported OAuth provider' });
    }

    const challenge = typeof req.query.challenge === 'string' ? req.query.challenge.trim() : '';
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
        return redirectLoginError(res, 'invalid_request');
    }

    const { clientId, clientSecret } = getProviderCredentials(provider);
    if (!clientId || !clientSecret) {
        return redirectLoginError(res, 'oauth_unavailable');
    }

    const redirectBase = getRedirectBase();
    if (!redirectBase) {
        return redirectLoginError(res, 'oauth_unavailable');
    }

    const state = crypto.randomBytes(32).toString('base64url');
    const cookiePayload = Buffer.from(
        JSON.stringify({ state, challenge, provider })
    ).toString('base64url');

    res.cookie(OAUTH_COOKIE_NAME, cookiePayload, {
        ...getBaseCookieOptions(),
        maxAge: OAUTH_COOKIE_MAX_AGE_MS,
    });

    const callbackUrl = `${redirectBase}/users/oauth/${provider}/callback`;

    if (provider === 'google') {
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: callbackUrl,
            response_type: 'code',
            scope: 'openid email',
            state,
        });
        return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
    }

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callbackUrl,
        scope: 'read:user user:email',
        state,
    });
    return res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
};

export const oauthCallbackController = async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!ALLOWED_PROVIDERS.has(provider)) {
        return res.status(400).json({ error: 'Unsupported OAuth provider' });
    }

    const cookies = parseCookies(req.headers.cookie);
    const rawCookie = cookies[OAUTH_COOKIE_NAME];
    let cookieData = null;
    if (rawCookie) {
        try {
            cookieData = JSON.parse(Buffer.from(rawCookie, 'base64url').toString('utf8'));
        } catch {
            cookieData = null;
        }
    }

    const incomingState = typeof req.query.state === 'string' ? req.query.state : '';
    const hasValidState =
        Boolean(cookieData?.state) &&
        Boolean(cookieData?.challenge) &&
        cookieData?.provider === provider &&
        constantTimeEqual(incomingState, cookieData.state);

    if (!hasValidState) {
        res.clearCookie(OAUTH_COOKIE_NAME, getBaseCookieOptions());
        return redirectLoginError(res, 'invalid_state');
    }

    res.clearCookie(OAUTH_COOKIE_NAME, getBaseCookieOptions());

    if (req.query.error) {
        const shortCode = req.query.error === 'access_denied' ? 'oauth_cancelled' : 'oauth_failed';
        return redirectLoginError(res, shortCode);
    }

    const authCode = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!authCode) {
        return redirectLoginError(res, 'missing_code');
    }

    const { clientId, clientSecret } = getProviderCredentials(provider);
    if (!clientId || !clientSecret) {
        return redirectLoginError(res, 'oauth_unavailable');
    }

    const redirectBase = getRedirectBase();
    const frontendUrl = getFrontendUrl();
    if (!redirectBase || !frontendUrl) {
        return redirectLoginError(res, 'oauth_unavailable');
    }

    const callbackUrl = `${redirectBase}/users/oauth/${provider}/callback`;

    try {
        const identity =
            provider === 'google'
                ? await fetchGoogleIdentity({
                      code: authCode,
                      clientId,
                      clientSecret,
                      redirectUri: callbackUrl,
                  })
                : await fetchGitHubIdentity({
                      code: authCode,
                      clientId,
                      clientSecret,
                      redirectUri: callbackUrl,
                  });

        if (identity.error) {
            return redirectLoginError(res, identity.error);
        }

        const { providerId, email } = identity;
        if (!email || email.length < 6 || email.length > 254) {
            return redirectLoginError(res, 'invalid_email');
        }

        const idField = provider === 'google' ? 'googleId' : 'githubId';
        let user = await userModel.findOne({ [idField]: providerId });

        if (!user) {
            const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const existingByEmail = await userModel.findOne({
                $or: [
                    { email },
                    { email: { $regex: new RegExp(`^${escaped}$`, 'i') } },
                ],
            });

            if (existingByEmail) {
                return redirectLoginError(res, 'account_exists');
            }

            try {
                user = await userModel.create({
                    email,
                    [idField]: providerId,
                });
            } catch (createErr) {
                if (createErr?.code === 11000 || createErr?.message?.includes('E11000')) {
                    return redirectLoginError(res, 'account_exists');
                }
                throw createErr;
            }
        }

        const oneTimeCode = crypto.randomBytes(32).toString('base64url');
        await redisService.set(
            `${OAUTH_CODE_PREFIX}${oneTimeCode}`,
            JSON.stringify({
                userId: user._id.toString(),
                challenge: cookieData.challenge,
            }),
            'EX',
            OAUTH_CODE_TTL_SECONDS
        );

        return res.redirect(
            `${frontendUrl}/oauth/callback?code=${encodeURIComponent(oneTimeCode)}`
        );
    } catch (err) {
        console.error(`OAuth ${provider} callback error:`, err.message);
        return redirectLoginError(res, 'oauth_failed');
    }
};

export const oauthExchangeController = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        const firstError = errors.array()[0]?.msg || 'Invalid OAuth exchange payload';
        return res.status(400).json({ error: firstError });
    }

    const code = String(req.body.code || '').trim();
    const verifier = String(req.body.verifier || '').trim();
    const redisKey = `${OAUTH_CODE_PREFIX}${code}`;

    try {
        const storedRaw = await redisService.get(redisKey);
        if (!storedRaw) {
            return res.status(401).json({ error: 'OAuth code is invalid or has expired' });
        }

        let stored;
        try {
            stored = JSON.parse(storedRaw);
        } catch {
            return res.status(401).json({ error: 'OAuth code is invalid or has expired' });
        }

        const computedChallenge = crypto
            .createHash('sha256')
            .update(verifier)
            .digest('base64url');

        if (!constantTimeEqual(computedChallenge, stored?.challenge)) {
            return res.status(400).json({ error: 'Invalid code verifier' });
        }

        await redisService.del(redisKey);

        const user = await userModel.findById(stored.userId).select('_id email +password');
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const token = user.generateJWT();

        return res.status(200).json({
            user: {
                _id: user._id,
                email: user.email,
                hasPassword: Boolean(user.password),
            },
            token,
        });
    } catch (err) {
        console.error('OAuth exchange error:', err.message);
        return res.status(500).json({ error: 'OAuth exchange failed' });
    }
};
