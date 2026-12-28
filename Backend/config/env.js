import dotenv from 'dotenv';
dotenv.config();

const normalizeUrlList = (raw = '') =>
    String(raw)
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean);

export const normalizeSingleUrl = (raw = '') =>
    String(raw || '').trim().replace(/\/+$/, '');

export const validateEnv = () => {
    const isProduction = process.env.NODE_ENV === 'production';
    const missing = [];

    if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
        missing.push('MONGODB_URI');
    }

    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
        missing.push('JWT_SECRET (must be at least 32 characters)');
    }

    if (isProduction && normalizeUrlList(process.env.CLIENT_URL).length === 0) {
        missing.push('CLIENT_URL');
    }

    const hasGoogleId = Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
    const hasGoogleSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim());
    if (hasGoogleId !== hasGoogleSecret) {
        if (!hasGoogleId) missing.push('GOOGLE_CLIENT_ID');
        if (!hasGoogleSecret) missing.push('GOOGLE_CLIENT_SECRET');
    }

    const hasGithubId = Boolean(process.env.GITHUB_CLIENT_ID?.trim());
    const hasGithubSecret = Boolean(process.env.GITHUB_CLIENT_SECRET?.trim());
    if (hasGithubId !== hasGithubSecret) {
        if (!hasGithubId) missing.push('GITHUB_CLIENT_ID');
        if (!hasGithubSecret) missing.push('GITHUB_CLIENT_SECRET');
    }

    const oauthConfigured = hasGoogleId || hasGoogleSecret || hasGithubId || hasGithubSecret;
    if (isProduction && oauthConfigured) {
        if (!normalizeSingleUrl(process.env.OAUTH_REDIRECT_BASE)) {
            missing.push('OAUTH_REDIRECT_BASE');
        }
        if (!normalizeSingleUrl(process.env.FRONTEND_URL) && normalizeUrlList(process.env.CLIENT_URL).length === 0) {
            missing.push('FRONTEND_URL');
        }
    }

    if (missing.length > 0) {
        console.error(`Fatal Error: Missing or invalid required environment variable(s): ${missing.join(', ')}`);
        process.exit(1);
    }
};

if (process.env.NODE_ENV !== 'test') {
    validateEnv();
}

export const getAllowedOrigins = () => {
    const origins = new Set(normalizeUrlList(process.env.CLIENT_URL));
    const frontendUrl = normalizeSingleUrl(process.env.FRONTEND_URL);
    if (frontendUrl && frontendUrl !== '*') {
        origins.add(frontendUrl);
    }
    if (origins.size === 0) {
        return ['http://localhost:5173'];
    }
    return Array.from(origins).filter((origin) => origin !== '*');
};

export const getFrontendUrl = () => {
    const configured = normalizeSingleUrl(process.env.FRONTEND_URL);
    if (configured) return configured;

    const clientOrigins = normalizeUrlList(process.env.CLIENT_URL).filter((o) => o !== '*');
    if (clientOrigins.length > 0) {
        return clientOrigins[0];
    }

    return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173';
};

export const getRedirectBase = () => {
    const configured = normalizeSingleUrl(process.env.OAUTH_REDIRECT_BASE);
    if (configured) return configured;
    return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000';
};

export default {
    validateEnv,
    getAllowedOrigins,
    getFrontendUrl,
    getRedirectBase,
};
