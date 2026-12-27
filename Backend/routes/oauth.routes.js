import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';
import * as oauthController from '../controllers/oauth.controller.js';

const router = Router();

const oauthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 30 : 150,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { error: 'Too many OAuth requests, please try again later.' },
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
