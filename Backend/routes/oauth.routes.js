import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';
import * as oauthController from '../controllers/oauth.controller.js';
import { getFrontendUrl } from '../config/env.js';

const router = Router();

// TEMP: remove after proxy check
router.use((req, _res, next) => {
    console.log('[oauth-proxy-check]', {
        path: req.path,
        ip: req.ip,
        xForwardedFor: req.headers['x-forwarded-for'] || null,
    });
    next();
});

const oauthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 100 : 150,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    handler: (req, res) => {
        if (req.method === 'GET') {
            const frontendUrl = getFrontendUrl();
            if (frontendUrl) {
                return res.redirect(`${frontendUrl}/login?error=oauth_rate_limited`);
            }
        }
        return res.status(429).json({
            error: 'Too many sign-in attempts. Please try again in 15 minutes.',
        });
    },
});

router.use(oauthLimiter);

router.post(
    '/exchange',
    [
        body('code').isString().trim().notEmpty().withMessage('OAuth code is required'),
        body('verifier')
            .isString()
            .trim()
            .isLength({ min: 43, max: 128 })
            .withMessage('Valid code verifier is required'),
    ],
    oauthController.oauthExchangeController
);

router.get('/:provider', oauthController.oauthStartController);
router.get('/:provider/callback', oauthController.oauthCallbackController);

export default router;
