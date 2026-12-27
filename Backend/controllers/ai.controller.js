import { validationResult } from 'express-validator';
import * as aiService from '../service/ai.service.js';
import { AI_MODELS, getDefaultModelId } from '../config/aiModels.js';
import { saveAndBroadcastMessage } from '../service/message.service.js';
import { buildProjectIndex } from '../service/projectIndex.service.js';
import { applyMultiFileOperations } from '../service/multiFileEdit.service.js';
import File from '../models/file.model.js';

const initSseResponse = (res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
};

const writeSseEvent = (res, event, data) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.flush?.();
};

const setupAbortOnDisconnect = (req, res) => {
    const controller = new AbortController();
    const handleClose = () => {
        if (!res.writableEnded) {
            controller.abort(new Error('Client disconnected'));
        }
    };
    req.on('close', handleClose);
    res.on('close', handleClose);
    return {
        signal: controller.signal,
        cleanup: () => {
            req.off('close', handleClose);
            res.off('close', handleClose);
        },
    };
};

export const handleAiChat = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { message, model } = req.body;
        let projectName = 'Volaitile Friday';
        let projectContext = null;

        if (req.project) {
            projectName = req.project.name;
            projectContext = {
                projectName: req.project.name,
                collaboratorCount: req.project.users?.length || 1,
            };
        }

        const { reply, source, model: answeringModel, requestedModel, latencyMs } =
            await aiService.generateAiChat({
                message,
                projectName,
                context: projectContext,
                model,
            });

        let savedMessage = null;
        if (req.project) {
            try {
                savedMessage = await saveAndBroadcastMessage({
                    projectId: req.project._id,
                    isAi: true,
                    text: reply,
                    model: answeringModel,
                    source,
                    requestedModel,
                    latencyMs,
                });
            } catch (saveErr) {
                console.warn('Could not save AI reply as message:', saveErr.message);
            }
        }

        const responsePayload = {
            reply,
            source,
            model: answeringModel,
            requestedModel,
            latencyMs,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            sender: 'Friday AI',
        };

        if (savedMessage) {
            responsePayload.message = savedMessage;
        }

        return res.status(200).json(responsePayload);
    } catch (error) {
        console.error('AI chat error:', error);
        return res.status(500).json({ error: 'Failed to process AI response' });
    }
};

export const handleStreamChatOrAssist = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    initSseResponse(res);
    const { signal, cleanup } = setupAbortOnDisconnect(req, res);

    try {
        const {
            message = '',
            prompt = '',
            action = 'chat',
            history = [],
            activeFileId = null,
            activeFileContent = '',
            selection = '',
            language = 'javascript',
            framework = 'express',
            model = 'auto',
            includeProjectContext = true,
            saveToChat = false,
        } = req.body;

        const userText = (message || prompt || '').trim();
        let activeFile = null;
        if (req.project && activeFileId) {
            activeFile = await File.findOne({
                _id: activeFileId,
                projectId: req.project._id,
            }).select('_id name path language content');
        }

        const effectiveContent =
            typeof activeFileContent === 'string' && activeFileContent.length > 0
                ? activeFileContent
                : activeFile?.content || '';

        const result = await aiService.streamIdeAssist({
            projectId: req.project?._id || null,
            projectName: req.project?.name || 'Volaitile Friday',
            action,
            message: userText,
            history,
            activeFile,
            activeFileContent: effectiveContent,
            selection,
            language: language || activeFile?.language || 'javascript',
            framework,
            model,
            includeProjectContext: Boolean(includeProjectContext),
            signal,
            onMeta: (meta) => {
                writeSseEvent(res, 'meta', meta);
            },
            onToken: (delta) => {
                writeSseEvent(res, 'token', { delta });
            },
        });

        let savedMessage = null;
        if (saveToChat && req.project && !signal.aborted && result.text) {
            try {
                savedMessage = await saveAndBroadcastMessage({
                    projectId: req.project._id,
                    isAi: true,
                    text: result.text,
                    model: result.model,
                    source: result.source,
                    requestedModel: result.requestedModel,
                    latencyMs: result.latencyMs,
                });
            } catch (saveErr) {
                console.warn('Could not persist streamed AI message:', saveErr.message);
            }
        }

        if (!signal.aborted) {
            writeSseEvent(res, 'done', {
                text: result.text,
                source: result.source,
                model: result.model,
                requestedModel: result.requestedModel,
                latencyMs: result.latencyMs,
                usedContextFiles: result.usedContextFiles || [],
                ...(savedMessage ? { message: savedMessage } : {}),
            });
        }
    } catch (error) {
        if (!signal.aborted && error?.name !== 'AbortError') {
            console.error('AI stream error:', error);
            writeSseEvent(res, 'error', {
                error: error?.message || 'AI streaming failed',
            });
        }
    } finally {
        cleanup();
        if (!res.writableEnded) {
            res.end();
        }
    }
};

export const handleGenerateCode = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { prompt, language, framework, model } = req.body;

        const { code, source, model: answeringModel, requestedModel, latencyMs } =
            await aiService.generateCodeSnippet({
                prompt,
                language: language || 'javascript',
                framework: framework || 'express',
                model,
            });

        return res.status(200).json({
            code,
            source,
            model: answeringModel,
            requestedModel,
            latencyMs,
        });
    } catch (error) {
        console.error('AI generate code error:', error);
        return res.status(500).json({ error: 'Failed to generate code' });
    }
};

export const handleReviewCode = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { code, language, model } = req.body;

        const { review, source, model: answeringModel, requestedModel, latencyMs } =
            await aiService.reviewCodeSnippet({
                code,
                language: language || 'javascript',
                model,
            });

        return res.status(200).json({
            review,
            source,
            model: answeringModel,
            requestedModel,
            latencyMs,
        });
    } catch (error) {
        console.error('AI review code error:', error);
        return res.status(500).json({ error: 'Failed to review code' });
    }
};

export const handleStructuredReview = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const {
            scope = 'file',
            code = '',
            fileId = null,
            filePath = 'untitled.js',
            language = 'javascript',
            model = 'auto',
        } = req.body;

        if (scope !== 'project' && !String(code || '').trim()) {
            return res.status(400).json({ error: 'Code is required for file or selection review' });
        }

        const result = await aiService.reviewCodeAdvanced({
            projectId: req.project?._id || null,
            projectName: req.project?.name || 'Volaitile Friday',
            scope,
            code,
            fileId,
            filePath,
            language,
            model,
        });

        return res.status(200).json(result);
    } catch (error) {
        console.error('AI structured review error:', error);
        return res.status(500).json({ error: 'Failed to perform structured code review' });
    }
};

export const handlePlanMultiFileEdits = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        if (!req.project) {
            return res.status(400).json({ error: 'Project ID is required' });
        }

        const {
            instruction,
            activeFileId = null,
            activeFileContent = null,
            model = 'auto',
        } = req.body;

        const plan = await aiService.planMultiFileEdits({
            projectId: req.project._id,
            projectName: req.project.name,
            instruction,
            activeFileId,
            activeFileContent,
            model,
        });

        return res.status(200).json(plan);
    } catch (error) {
        console.error('AI plan multi-file edits error:', error);
        return res.status(500).json({ error: 'Failed to plan multi-file edits' });
    }
};

export const handleApplyMultiFileEdits = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        if (!req.project) {
            return res.status(400).json({ error: 'Project ID is required' });
        }

        const { operations, forceOverwrite = false } = req.body;
        const result = await applyMultiFileOperations({
            projectId: req.project._id,
            operations,
            userId: req.currentUserId,
            forceOverwrite: Boolean(forceOverwrite),
        });

        if (result.hasConflicts) {
            return res.status(409).json({
                error: 'One or more files were modified concurrently since this proposal was generated.',
                ...result,
            });
        }

        if (!result.ok) {
            return res.status(422).json({
                error: 'Failed to apply one or more proposed file operations.',
                ...result,
            });
        }

        return res.status(200).json(result);
    } catch (error) {
        console.error('Apply multi-file edits error:', error);
        const status = error.status || 400;
        return res.status(status).json({ error: error.message || 'Failed to apply edits' });
    }
};

export const handleGetProjectContextSummary = async (req, res) => {
    try {
        if (!req.project) {
            return res.status(400).json({ error: 'Project ID is required' });
        }

        const index = await buildProjectIndex({ projectId: req.project._id });
        return res.status(200).json({
            totalIndexedFiles: index.files.length,
            excludedCount: index.excludedCount,
            languages: index.languages,
            frameworks: index.frameworks,
            tree: index.tree,
            endpoints: index.endpoints,
            models: index.models,
        });
    } catch (error) {
        console.error('Get project context summary error:', error);
        return res.status(500).json({ error: 'Failed to index project context' });
    }
};

export const handleGetAiModels = (req, res) => {
    try {
        const defaultModelId = getDefaultModelId();
        const models = AI_MODELS.map((m) => ({
            id: m.id,
            label: m.label,
            speed: m.speed,
            maxOutputTokens: m.maxOutputTokens,
            temperature: m.temperature,
            supportsStreaming: m.supportsStreaming,
            isDefault: m.id === defaultModelId,
        }));

        return res.status(200).json({
            models,
            defaultModel: defaultModelId,
        });
    } catch (error) {
        console.error('AI get models error:', error);
        return res.status(500).json({ error: 'Failed to retrieve AI models' });
    }
};

export default {
    handleAiChat,
    handleStreamChatOrAssist,
    handleGenerateCode,
    handleReviewCode,
    handleStructuredReview,
    handlePlanMultiFileEdits,
    handleApplyMultiFileEdits,
    handleGetProjectContextSummary,
    handleGetAiModels,
};

