import { Router } from 'express';
import { body } from 'express-validator';
import * as aiController from '../controllers/ai.controller.js';
import * as authMiddleware from '../middleware/auth.middleware.js';
import { requireProjectMember } from '../middleware/projectAccess.js';
import { isAllowedModel, getDefaultModelId } from '../config/aiModels.js';
import { MAX_MESSAGE_LENGTH } from '../service/message.service.js';
import { aiRateLimitMiddleware } from '../service/aiRateLimiter.js';

const router = Router();

// Apply authUser to all AI routes
router.use(authMiddleware.authUser);

/**
 * Validates and sanitizes the optional model field against the allowlist.
 * If value is unknown or invalid, falls back to DEFAULT_MODEL.
 */
const modelValidation = body('model')
    .optional({ nullable: true, checkFalsy: false })
    .isString().withMessage('Model must be a string')
    .customSanitizer((val) => {
        if (!val || typeof val !== 'string') return getDefaultModelId();
        const trimmed = val.trim();
        if (trimmed === 'auto' || isAllowedModel(trimmed)) {
            return trimmed;
        }
        return getDefaultModelId();
    });

const languageValidation = body('language')
    .optional({ values: 'falsy' })
    .isString().withMessage('Language must be a string')
    .trim()
    .isLength({ max: 30 }).withMessage('Language must not exceed 30 characters')
    .matches(/^[\w+#.\- ]+$/).withMessage('Language contains invalid characters');

const frameworkValidation = body('framework')
    .optional({ values: 'falsy' })
    .isString().withMessage('Framework must be a string')
    .trim()
    .isLength({ max: 30 }).withMessage('Framework must not exceed 30 characters')
    .matches(/^[\w+#.\- ]+$/).withMessage('Framework contains invalid characters');

router.get('/models', aiController.handleGetAiModels);

router.post(
    '/chat',
    requireProjectMember,
    aiRateLimitMiddleware,
    [
        body('message')
            .isString().withMessage('Message must be a string')
            .trim()
            .isLength({ min: 1, max: MAX_MESSAGE_LENGTH }).withMessage(`Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters`),
        modelValidation,
    ],
    aiController.handleAiChat
);

router.post(
    ['/chat/stream', '/assist/stream'],
    requireProjectMember,
    aiRateLimitMiddleware,
    [
        body('action')
            .optional()
            .isIn(['chat', 'generate', 'explain', 'refactor', 'debug', 'unit-tests', 'ask-project'])
            .withMessage('Invalid assistant action'),
        body('message')
            .optional()
            .isString().withMessage('Message must be a string')
            .trim()
            .isLength({ max: 12000 }).withMessage('Message must not exceed 12000 characters'),
        body('prompt')
            .optional()
            .isString().withMessage('Prompt must be a string')
            .trim()
            .isLength({ max: 20000 }).withMessage('Prompt must not exceed 20000 characters'),
        body('history')
            .optional()
            .isArray({ max: 20 }).withMessage('History must be an array'),
        body('selection')
            .optional()
            .isString().isLength({ max: 15000 }),
        body('activeFileContent')
            .optional()
            .isString().isLength({ max: 204800 }),
        body().custom((val) => {
            const hasMsg = typeof val?.message === 'string' && val.message.trim().length > 0;
            const hasPrompt = typeof val?.prompt === 'string' && val.prompt.trim().length > 0;
            const actionAllowsImplicit = ['explain', 'refactor', 'debug', 'unit-tests'].includes(val?.action);
            if (!hasMsg && !hasPrompt && !actionAllowsImplicit) {
                throw new Error('A message or prompt is required');
            }
            return true;
        }),
        modelValidation,
        languageValidation,
        frameworkValidation,
    ],
    aiController.handleStreamChatOrAssist
);

router.post(
    '/generate-code',
    aiRateLimitMiddleware,
    [
        body('prompt')
            .isString().withMessage('Prompt must be a string')
            .trim()
            .isLength({ min: 1, max: 20000 }).withMessage('Prompt must be between 1 and 20000 characters'),
        modelValidation,
        languageValidation,
        frameworkValidation,
    ],
    aiController.handleGenerateCode
);

router.post(
    '/review',
    aiRateLimitMiddleware,
    [
        body('code')
            .isString().withMessage('Code must be a string')
            .isLength({ min: 1, max: 20000 }).withMessage('Code must be between 1 and 20000 characters'),
        modelValidation,
        languageValidation,
        frameworkValidation,
    ],
    aiController.handleReviewCode
);

router.post(
    '/review/structured',
    requireProjectMember,
    aiRateLimitMiddleware,
    [
        body('scope')
            .optional()
            .isIn(['selection', 'file', 'project'])
            .withMessage('Scope must be selection, file, or project'),
        body('code')
            .optional()
            .isString()
            .isLength({ max: 204800 }),
        modelValidation,
        languageValidation,
    ],
    aiController.handleStructuredReview
);

router.post(
    '/plan-edits',
    requireProjectMember,
    aiRateLimitMiddleware,
    [
        body('projectId')
            .isMongoId().withMessage('Valid projectId is required'),
        body('instruction')
            .isString().withMessage('Instruction must be a string')
            .trim()
            .isLength({ min: 3, max: 4000 }).withMessage('Instruction must be between 3 and 4000 characters'),
        body('activeFileContent')
            .optional({ nullable: true })
            .isString()
            .isLength({ max: 204800 }),
        modelValidation,
    ],
    aiController.handlePlanMultiFileEdits
);

router.post(
    '/apply-edits',
    requireProjectMember,
    [
        body('projectId')
            .isMongoId().withMessage('Valid projectId is required'),
        body('operations')
            .isArray({ min: 1, max: 20 }).withMessage('Operations must be a non-empty array (max 20)'),
        body('forceOverwrite')
            .optional()
            .isBoolean(),
    ],
    aiController.handleApplyMultiFileEdits
);

router.get(
    '/context/:projectId',
    requireProjectMember,
    aiController.handleGetProjectContextSummary
);

export default router;
