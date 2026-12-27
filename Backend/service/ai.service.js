/**
 * Friday AI Assistant Service
 * Provides contextual AI responses, code generation, and code review.
 * Model-aware: resolves models per request, applies task-specific settings,
 * supports auto-selection, resilient retry fallback chain, and offline engine.
 */

import {
    getDefaultModelId,
    getNextModel,
    resolveModel,
    TASK_CONFIGS,
} from '../config/aiModels.js';
import {
    retrieveProjectContext,
    redactSecrets,
    isExcludedFromAiContext,
    computeContentHash,
} from './projectIndex.service.js';

const SEVERITY_LEVELS = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
const VALID_CATEGORIES = [
    'Security',
    'Performance',
    'Memory Leak',
    'Error Handling',
    'Async',
    'Database',
    'API Design',
    'Duplication',
    'Maintainability',
    'Accessibility',
    'Runtime',
];

const linkAbortSignals = (parentSignal, timeoutMs = 45000) => {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort(parentSignal?.reason || new Error('Aborted by client'));
    if (parentSignal) {
        if (parentSignal.aborted) {
            onParentAbort();
        } else {
            parentSignal.addEventListener('abort', onParentAbort, { once: true });
        }
    }
    const timer = setTimeout(() => {
        controller.abort(new Error('AI request timed out'));
    }, timeoutMs);

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            if (parentSignal) {
                parentSignal.removeEventListener('abort', onParentAbort);
            }
        },
    };
};

export const extractJsonObject = (rawText = '') => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return null;

    // Strip outer markdown ```json ... ``` fence if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

    try {
        return JSON.parse(candidate);
    } catch {
        const firstBrace = candidate.indexOf('{');
        const lastBrace = candidate.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
            try {
                return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
            } catch {
                return null;
            }
        }
        return null;
    }
};

export const streamGeminiApi = async ({
    apiKey,
    model,
    prompt,
    systemInstruction = '',
    contents = null,
    temperature = 0.7,
    maxOutputTokens = 2048,
    signal = null,
    onToken,
}) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;

    const requestContents = Array.isArray(contents) && contents.length > 0
        ? contents
        : [
              {
                  role: 'user',
                  parts: [{ text: `${systemInstruction ? systemInstruction + '\n\n' : ''}${prompt}` }],
              },
          ];

    const payload = {
        ...(systemInstruction && Array.isArray(contents) && contents.length > 0
            ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
            : {}),
        contents: requestContents,
        generationConfig: {
            temperature,
            maxOutputTokens,
        },
    };

    const { signal: combinedSignal, cleanup } = linkAbortSignals(signal, 60000);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal: combinedSignal,
        });

        if (!response.ok) {
            let errorDetails = '';
            try {
                const errData = await response.json();
                errorDetails = errData?.error?.message || '';
            } catch {
                // Ignore parse failure
            }

            if (response.status === 404 || /not found|model.*not.*found/i.test(errorDetails)) {
                console.warn(
                    `[AI Service] Warning: Gemini model "${model}" not found (HTTP ${response.status}).`
                );
            }
            throw new Error(
                `Gemini streaming error ${response.status}${errorDetails ? `: ${errorDetails}` : ''}`
            );
        }

        if (!response.body) {
            throw new Error('Empty stream body from Gemini API');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let fullText = '';

        const processLine = (line) => {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) return;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') return;

            try {
                const parsed = JSON.parse(jsonStr);
                const parts = parsed?.candidates?.[0]?.content?.parts || [];
                const chunkText = parts
                    .filter((part) => !part.thought && typeof part.text === 'string')
                    .map((part) => part.text)
                    .join('');
                if (chunkText) {
                    fullText += chunkText;
                    onToken?.(chunkText);
                }
            } catch {
                // Ignore incomplete or keepalive frame
            }
        };

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                processLine(line);
            }
        }

        if (buffer.trim()) {
            processLine(buffer);
        }

        if (!fullText) {
            throw new Error('No streamed content returned from Gemini API');
        }

        return fullText;
    } finally {
        cleanup();
    }
};

export const callGeminiApi = async ({
    apiKey,
    model,
    prompt,
    systemInstruction = '',
    temperature = 0.7,
    maxOutputTokens = 2048,
}) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const payload = {
        contents: [
            {
                role: 'user',
                parts: [{ text: `${systemInstruction ? systemInstruction + '\n\n' : ''}${prompt}` }],
            },
        ],
        generationConfig: {
            temperature,
            maxOutputTokens,
        },
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
        });

        if (!response.ok) {
            let errorDetails = '';
            try {
                const errData = await response.json();
                errorDetails = errData?.error?.message || '';
            } catch {
                // Ignore json parse error
            }

            if (response.status === 404 || /not found|model.*not.*found/i.test(errorDetails)) {
                console.warn(
                    `[AI Service] Warning: Gemini model "${model}" not found (HTTP ${response.status}). The model may be retired or unavailable.`
                );
            }

            throw new Error(`Gemini API returned status ${response.status}${errorDetails ? `: ${errorDetails}` : ''}`);
        }

        const data = await response.json();
        const candidate = data.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const text = parts
            .filter((part) => !part.thought && typeof part.text === 'string')
            .map((part) => part.text)
            .join('');

        if (!text) {
            throw new Error('No content returned from Gemini API');
        }
        return text;
    } finally {
        clearTimeout(timeoutId);
    }
};

export const getBuiltInResponse = (message, projectName = 'your project') => {
    const text = message.toLowerCase().trim();

    if (/\b(?:docker|dockerfile)\b/i.test(text)) {
        return `### Recommended Dockerfile for ${projectName}

\`\`\`dockerfile
# Multi-stage Dockerfile for optimized production build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build --if-present

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --only=production
COPY --from=builder /app ./
EXPOSE 3000
USER node
CMD ["npm", "start"]
\`\`\`

**Tips:**
- Use \`.dockerignore\` to exclude \`node_modules\`, \`.git\`, and \`.env\`.
- Keep image size small with Alpine or Slim bases.`;
    }

    if (/\b(?:auth|authentication|jwt|login|token)\b/i.test(text)) {
        return `### Authentication Best Practices for ${projectName}

1. **Token Invalidation / Blacklisting:** When users log out, blacklist their JWT until expiration (supported via Redis/memory store).
2. **Short-lived Access Tokens:** Keep access tokens under 15-60 minutes, paired with secure refresh tokens or cookies.
3. **Password Security:** Use bcrypt with at least 10-12 salt rounds before persisting to MongoDB.
4. **Rate Limiting:** Protect \`/users/login\` and \`/users/register\` with strict window rate limits (already active in your routes).`;
    }

    if (/\b(?:mongo|mongodb|database|mongoose|schema)\b/i.test(text)) {
        return `### Database Optimization & Schema Design

- **Indexes:** Ensure fields used in frequent queries (such as \`email\`, \`users\`, or foreign keys) have explicit unique or secondary indexes.
- **Population:** For populated references (e.g. \`.populate('users')\`), keep projected fields minimal (e.g., \`email _id\`) to reduce payload overhead.
- **Transactions:** Use Mongoose sessions for multi-document operations to prevent inconsistencies.`;
    }

    if (/\b(?:test|testing|jest|vitest)\b/i.test(text)) {
        return `### Testing Recommendations for ${projectName}

\`\`\`javascript
// Example Supertest integration test for ${projectName}
import request from 'supertest';
import app from '../app.js';

describe('Project Endpoints', () => {
    it('should return health status', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('healthy');
    });
});
\`\`\`

Use \`supertest\` for integration tests and \`vitest\` for fast ESM runner support.`;
    }

    if (/\b(?:git|github|branch|commit)\b/i.test(text)) {
        return `### Recommended Git Workflow for ${projectName}

\`\`\`bash
# Create and switch to a feature branch
git checkout -b feat/your-feature-name

# Stage and make atomic commits
git add .
git commit -m "feat: implement your feature description"

# Keep updated with main
git fetch origin
git rebase origin/main
\`\`\``;
    }

    if (/\bhelp\b/i.test(text) || text.startsWith('/')) {
        return `### Friday Assistant Command Hub

Here are the tools and actions available in **${projectName}**:
- **/docker** – Generate production-ready container setups
- **/auth** – Review JWT security, token revocation & password hashing
- **/db** – Inspect database schema and query tuning
- **/test** – Review API test suites and mock setups
- **/git** – Branching strategies and clean commit guidelines
- Or ask any direct question about your code, debugging, or architecture!`;
    }

    return `Hello! I'm Friday, your AI engineering companion for **${projectName}**.

I reviewed your message: "${message}".

I can help you:
- Scaffold files, API endpoints, or database schemas
- Write and optimize Docker, Kubernetes, or deployment configs
- Debug server errors or inspect authorization middleware
- Review code snippets for security and performance

Let me know what you'd like to build or troubleshoot!`;
};

/**
 * Execute AI request with retry fallback chain:
 * 1. Primary resolved model
 * 2. Next model in registry on error
 * 3. Offline engine if all Gemini calls fail
 * Logs failure warnings without revealing the API key.
 */
const executeAiWithFallback = async ({
    task,
    requestedModel,
    prompt,
    systemInstruction,
    generationConfig,
    getOfflineFallback,
}) => {
    const startTime = performance.now();
    const apiKey = process.env.GEMINI_API_KEY;
    const resolvedRequestedModel = requestedModel || getDefaultModelId();
    const primaryModelId = resolveModel(resolvedRequestedModel, task);

    if (apiKey) {
        // Try primary model
        try {
            const text = await callGeminiApi({
                apiKey,
                model: primaryModelId,
                prompt,
                systemInstruction,
                temperature: generationConfig.temperature,
                maxOutputTokens: generationConfig.maxOutputTokens,
            });
            const latencyMs = Math.round(performance.now() - startTime);
            return {
                text,
                source: 'gemini',
                model: primaryModelId,
                requestedModel: resolvedRequestedModel,
                latencyMs,
            };
        } catch (primaryErr) {
            const safeMsg = String(primaryErr.message || primaryErr).replace(apiKey, '[REDACTED]');
            console.warn(
                `[AI Service] Primary model "${primaryModelId}" failed (${safeMsg}). Retrying with next model in registry...`
            );

            // Retry once with next model in registry
            const nextModel = getNextModel(primaryModelId);
            try {
                const text = await callGeminiApi({
                    apiKey,
                    model: nextModel.id,
                    prompt,
                    systemInstruction,
                    temperature: generationConfig.temperature,
                    maxOutputTokens: generationConfig.maxOutputTokens,
                });
                const latencyMs = Math.round(performance.now() - startTime);
                return {
                    text,
                    source: 'gemini',
                    model: nextModel.id,
                    requestedModel: resolvedRequestedModel,
                    latencyMs,
                };
            } catch (secondaryErr) {
                const safeSecondaryMsg = String(secondaryErr.message || secondaryErr).replace(apiKey, '[REDACTED]');
                console.warn(
                    `[AI Service] Fallback model "${nextModel.id}" failed (${safeSecondaryMsg}). Falling back to offline engine.`
                );
            }
        }
    }

    // Offline fallback
    const fallbackText = getOfflineFallback();
    const latencyMs = Math.round(performance.now() - startTime);
    return {
        text: fallbackText,
        source: 'offline',
        model: 'offline',
        requestedModel: resolvedRequestedModel,
        latencyMs,
    };
};

export const streamAiWithFallback = async ({
    task,
    requestedModel,
    prompt,
    contents = null,
    systemInstruction,
    generationConfig,
    signal = null,
    onMeta,
    onToken,
    getOfflineFallback,
}) => {
    const startTime = performance.now();
    const apiKey = process.env.GEMINI_API_KEY;
    const resolvedRequestedModel = requestedModel || getDefaultModelId();
    const primaryModelId = resolveModel(resolvedRequestedModel, task);

    if (apiKey) {
        let emittedAnyToken = false;
        const forwardToken = (chunk) => {
            if (!emittedAnyToken) {
                emittedAnyToken = true;
                onMeta?.({
                    source: 'gemini',
                    model: primaryModelId,
                    requestedModel: resolvedRequestedModel,
                    streaming: true,
                });
            }
            onToken?.(chunk);
        };

        try {
            const text = await streamGeminiApi({
                apiKey,
                model: primaryModelId,
                prompt,
                contents,
                systemInstruction,
                temperature: generationConfig.temperature,
                maxOutputTokens: generationConfig.maxOutputTokens,
                signal,
                onToken: forwardToken,
            });
            return {
                text,
                source: 'gemini',
                model: primaryModelId,
                requestedModel: resolvedRequestedModel,
                latencyMs: Math.round(performance.now() - startTime),
            };
        } catch (primaryErr) {
            if (signal?.aborted || primaryErr?.name === 'AbortError') {
                throw primaryErr;
            }
            const safeMsg = String(primaryErr.message || primaryErr).replace(apiKey, '[REDACTED]');
            console.warn(
                `[AI Service] Streaming primary model "${primaryModelId}" failed (${safeMsg}). Retrying fallback model...`
            );

            // Only switch models seamlessly if no partial text was sent yet
            if (!emittedAnyToken) {
                const nextModel = getNextModel(primaryModelId);
                let secondaryEmitted = false;
                try {
                    const text = await streamGeminiApi({
                        apiKey,
                        model: nextModel.id,
                        prompt,
                        contents,
                        systemInstruction,
                        temperature: generationConfig.temperature,
                        maxOutputTokens: generationConfig.maxOutputTokens,
                        signal,
                        onToken: (chunk) => {
                            if (!secondaryEmitted) {
                                secondaryEmitted = true;
                                onMeta?.({
                                    source: 'gemini',
                                    model: nextModel.id,
                                    requestedModel: resolvedRequestedModel,
                                    streaming: true,
                                });
                            }
                            onToken?.(chunk);
                        },
                    });
                    return {
                        text,
                        source: 'gemini',
                        model: nextModel.id,
                        requestedModel: resolvedRequestedModel,
                        latencyMs: Math.round(performance.now() - startTime),
                    };
                } catch (secondaryErr) {
                    if (signal?.aborted || secondaryErr?.name === 'AbortError') {
                        throw secondaryErr;
                    }
                    const safeSec = String(secondaryErr.message || secondaryErr).replace(apiKey, '[REDACTED]');
                    console.warn(
                        `[AI Service] Streaming fallback "${nextModel.id}" failed (${safeSec}). Falling back to offline engine.`
                    );
                    if (secondaryEmitted) {
                        throw secondaryErr;
                    }
                }
            } else {
                throw primaryErr;
            }
        }
    }

    const fallbackText = await getOfflineFallback();
    onMeta?.({
        source: 'offline',
        model: 'offline',
        requestedModel: resolvedRequestedModel,
        streaming: false,
    });
    onToken?.(fallbackText);
    return {
        text: fallbackText,
        source: 'offline',
        model: 'offline',
        requestedModel: resolvedRequestedModel,
        latencyMs: Math.round(performance.now() - startTime),
    };
};

export const generateAiChat = async ({ message, projectName, context, model }) => {
    const taskConfig = TASK_CONFIGS.chat;
    const systemInstruction = taskConfig.getSystemInstruction(projectName);
    const prompt = context
        ? `Project Context: ${JSON.stringify(context)}\n\nUser Question: ${message}`
        : message;

    const result = await executeAiWithFallback({
        task: 'chat',
        requestedModel: model,
        prompt,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        getOfflineFallback: () => getBuiltInResponse(message, projectName),
    });

    return {
        reply: result.text,
        source: result.source,
        model: result.model,
        requestedModel: result.requestedModel,
        latencyMs: result.latencyMs,
    };
};

export const generateCodeSnippet = async ({ prompt, language = 'javascript', framework = 'express', model }) => {
    const taskConfig = TASK_CONFIGS['generate-code'];
    const systemInstruction = taskConfig.getSystemInstruction({ language, framework });

    const result = await executeAiWithFallback({
        task: 'generate-code',
        requestedModel: model,
        prompt,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        getOfflineFallback: () => `// Auto-generated ${language} template (${framework})
// Prompt: ${prompt}

export const handler = async (req, res) => {
    try {
        // Implementation for: ${prompt}
        res.status(200).json({ success: true, message: 'Operation executed successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
`,
    });

    return {
        code: result.text,
        source: result.source,
        model: result.model,
        requestedModel: result.requestedModel,
        latencyMs: result.latencyMs,
    };
};

export const reviewCodeSnippet = async ({ code, language = 'javascript', model }) => {
    const taskConfig = TASK_CONFIGS.review;
    const systemInstruction = taskConfig.getSystemInstruction({ language });

    const result = await executeAiWithFallback({
        task: 'review',
        requestedModel: model,
        prompt: code,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        getOfflineFallback: () => {
            const issues = [];
            if (code.includes('eval(')) issues.push('High Severity: Detected eval() which is vulnerable to remote code execution.');
            if (code.includes('password') && !code.includes('hash')) issues.push('Warning: Plaintext password handling detected.');
            if (code.includes('var ')) issues.push('Style: Use const or let instead of legacy var.');

            return `### Code Review Report (${language})

${issues.length === 0 ? 'No critical vulnerabilities found in preliminary static analysis.' : '**Identified Opportunities:**\n' + issues.map((i) => `- ${i}`).join('\n')}

**Recommendations:**
- Ensure all asynchronous database or network calls are wrapped in \`try/catch\` blocks.
- Sanitize and validate all incoming inputs using \`express-validator\` or zod.
- Keep dependencies updated and monitor CVEs.`;
        },
    });

    return {
        review: result.text,
        source: result.source,
        model: result.model,
        requestedModel: result.requestedModel,
        latencyMs: result.latencyMs,
    };
};

const normalizeSeverity = (val) => {
    const clean = String(val || '').trim().toLowerCase();
    const match = SEVERITY_LEVELS.find((s) => s.toLowerCase() === clean);
    return match || 'Medium';
};

const normalizeCategory = (val) => {
    const clean = String(val || '').trim().toLowerCase();
    const match = VALID_CATEGORIES.find((c) => c.toLowerCase() === clean);
    return match || 'Maintainability';
};

/**
 * Verifies AI-returned file paths and line ranges against real source files
 * to eliminate hallucinated line numbers or paths.
 */
export const validateReviewFindings = (rawFindings = [], filesByPath = new Map()) => {
    if (!Array.isArray(rawFindings)) return [];

    const verified = [];
    for (let i = 0; i < rawFindings.length; i += 1) {
        const f = rawFindings[i];
        if (!f || typeof f !== 'object') continue;

        let targetPath = String(f.filePath || '').replace(/\\/g, '/').trim();
        let fileEntry = filesByPath.get(targetPath);

        if (!fileEntry) {
            // Try matching by basename if unique or first match
            const lower = targetPath.toLowerCase();
            for (const [candidatePath, entry] of filesByPath.entries()) {
                if (candidatePath.toLowerCase().endsWith(lower) && lower.length > 0) {
                    targetPath = candidatePath;
                    fileEntry = entry;
                    break;
                }
            }
        }

        if (!fileEntry && filesByPath.size === 1) {
            const first = filesByPath.entries().next().value;
            targetPath = first[0];
            fileEntry = first[1];
        }

        if (!fileEntry) continue;

        const lines = Array.isArray(fileEntry.lines)
            ? fileEntry.lines
            : String(fileEntry.content || '').split(/\r?\n/);
        const totalLines = Math.max(1, lines.length);

        let startLine = Math.max(1, Math.min(totalLines, parseInt(f.startLine, 10) || 1));
        let endLine = Math.max(startLine, Math.min(totalLines, parseInt(f.endLine, 10) || startLine));
        let lineVerified = false;

        const snippetHint = String(f.matchSnippet || '').trim();
        if (snippetHint && snippetHint.length >= 4) {
            const firstToken = snippetHint.split(/\r?\n/)[0].trim();
            const currentRangeText = lines.slice(startLine - 1, endLine).join('\n');
            if (currentRangeText.includes(firstToken)) {
                lineVerified = true;
            } else {
                const foundIdx = lines.findIndex((l) => l.includes(firstToken));
                if (foundIdx !== -1) {
                    const span = Math.max(0, endLine - startLine);
                    startLine = foundIdx + 1;
                    endLine = Math.min(totalLines, startLine + span);
                    lineVerified = true;
                }
            }
        } else if (parseInt(f.startLine, 10) >= 1 && parseInt(f.startLine, 10) <= totalLines) {
            lineVerified = true;
        }

        const originalSnippet = lines.slice(startLine - 1, endLine).join('\n');

        verified.push({
            id: `finding-${i + 1}-${computeContentHash(`${targetPath}:${startLine}:${f.title}`).slice(0, 8)}`,
            severity: normalizeSeverity(f.severity),
            category: normalizeCategory(f.category),
            title: String(f.title || 'Code Quality Issue').slice(0, 140),
            filePath: targetPath,
            fileId: fileEntry.fileId || null,
            startLine,
            endLine,
            lineVerified,
            originalSnippet,
            description: String(f.description || '').slice(0, 1200),
            technicalExplanation: String(f.technicalExplanation || '').slice(0, 1500),
            recommendation: String(f.recommendation || '').slice(0, 1200),
            suggestedCode: typeof f.suggestedCode === 'string' ? f.suggestedCode : '',
        });
    }

    const severityRank = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4 };
    verified.sort(
        (a, b) =>
            (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9) ||
            a.filePath.localeCompare(b.filePath) ||
            a.startLine - b.startLine
    );

    return verified;
};

const runStaticHeuristicFindings = (files = []) => {
    const findings = [];
    for (const file of files) {
        const lines = file.lines || String(file.content || '').split(/\r?\n/);
        for (let idx = 0; idx < lines.length; idx += 1) {
            const line = lines[idx];
            const lineNo = idx + 1;

            if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
                findings.push({
                    severity: 'Critical',
                    category: 'Security',
                    title: 'Dynamic code execution detected',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'eval() / new Function() executes arbitrary strings as JavaScript.',
                    technicalExplanation: 'Untrusted input reaching dynamic code execution enables Remote Code Execution (RCE) and XSS.',
                    recommendation: 'Replace dynamic evaluation with explicit lookup maps or JSON.parse().',
                    suggestedCode: line.replace(/eval\s*\(/g, '/* TODO: remove eval */ JSON.parse('),
                });
            }

            if (/dangerouslySetInnerHTML/.test(line)) {
                findings.push({
                    severity: 'High',
                    category: 'Security',
                    title: 'Unsanitized dangerouslySetInnerHTML usage',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Direct HTML injection bypasses React XSS escaping.',
                    technicalExplanation: 'Attackers controlling HTML strings can inject malicious event handlers or scripts.',
                    recommendation: 'Render structured React nodes or sanitize HTML strictly with DOMPurify.',
                    suggestedCode: '',
                });
            }

            if (/console\.log\(/.test(line) && /(password|token|secret|authorization|jwt)/i.test(line)) {
                findings.push({
                    severity: 'High',
                    category: 'Security',
                    title: 'Potential credential exposure in logs',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Logging sensitive variables can leak credentials to log aggregators.',
                    technicalExplanation: 'Plaintext tokens or secrets in logs persist beyond request scope.',
                    recommendation: 'Remove sensitive fields from log statements or redact them first.',
                    suggestedCode: `// Redact sensitive values before logging`,
                });
            }

            if (/setInterval\s*\(/.test(line) && !lines.join('\n').includes('clearInterval')) {
                findings.push({
                    severity: 'Medium',
                    category: 'Memory Leak',
                    title: 'setInterval without corresponding clearInterval',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Timers without cleanup leak closures and run indefinitely.',
                    technicalExplanation: 'In React effects or transient services, un-cleared intervals retain stale references.',
                    recommendation: 'Store the interval ID and call clearInterval during cleanup/unmount.',
                    suggestedCode: '',
                });
            }

            if (/\baddEventListener\s*\(/.test(line) && !lines.join('\n').includes('removeEventListener')) {
                findings.push({
                    severity: 'Medium',
                    category: 'Memory Leak',
                    title: 'Event listener registered without cleanup',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Listener is added without a matching removeEventListener call.',
                    technicalExplanation: 'Repeated mounts accumulate duplicate handlers and hold detached DOM references.',
                    recommendation: 'Return a cleanup handler invoking removeEventListener with the same callback.',
                    suggestedCode: '',
                });
            }

            if (/\bfor\s*\(.*\)\s*\{/.test(line)) {
                const block = lines.slice(idx, Math.min(lines.length, idx + 8)).join('\n');
                if (/await\s+/.test(block) && /\.(find|findOne|create|save|updateOne|fetch)\(/.test(block)) {
                    findings.push({
                        severity: 'Medium',
                        category: 'Performance',
                        title: 'Sequential await inside loop (N+1 pattern)',
                        filePath: file.path,
                        startLine: lineNo,
                        endLine: Math.min(lines.length, lineNo + 4),
                        matchSnippet: line.trim(),
                        description: 'Awaiting I/O sequentially inside a loop serializes latency.',
                        technicalExplanation: 'Batching queries with $in or running bounded Promise.all improves throughput substantially.',
                        recommendation: 'Batch queries or parallelize independent async operations.',
                        suggestedCode: '',
                    });
                }
            }

            if (/\bcatch\s*\(\s*[A-Za-z_$]*\s*\)\s*\{\s*\}/.test(line)) {
                findings.push({
                    severity: 'Low',
                    category: 'Error Handling',
                    title: 'Empty catch block swallows errors silently',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Swallowing exceptions hides failures during debugging and production incidents.',
                    technicalExplanation: 'Callers receive no signal that an operation failed.',
                    recommendation: 'Log context appropriately or handle/rethrow typed errors.',
                    suggestedCode: '',
                });
            }

            if (/<img\b(?![^>]*\balt=)/i.test(line)) {
                findings.push({
                    severity: 'Informational',
                    category: 'Accessibility',
                    title: 'Image element missing alt attribute',
                    filePath: file.path,
                    startLine: lineNo,
                    endLine: lineNo,
                    matchSnippet: line.trim(),
                    description: 'Screen readers rely on alt text to describe non-decorative images.',
                    technicalExplanation: 'Omitting alt causes assistive technologies to read raw file URLs.',
                    recommendation: 'Add a descriptive alt="..." attribute or alt="" for decorative images.',
                    suggestedCode: '',
                });
            }
        }
    }
    return findings.slice(0, 25);
};

export const streamIdeAssist = async ({
    projectId = null,
    projectName = 'Volaitile Friday',
    action = 'chat', // 'chat' | 'generate' | 'explain' | 'refactor' | 'debug' | 'unit-tests' | 'ask-project'
    message = '',
    history = [],
    activeFile = null,
    activeFileContent = '',
    selection = '',
    language = 'javascript',
    framework = 'express',
    model = 'auto',
    includeProjectContext = true,
    signal = null,
    onMeta,
    onToken,
}) => {
    const safeUserMessage = redactSecrets(String(message || '').trim());
    const safeSelection = redactSecrets(String(selection || '').slice(0, 8000));
    const safeActiveCode = redactSecrets(String(activeFileContent || '').slice(0, 12000));

    let projectRag = null;
    if (projectId && includeProjectContext) {
        const searchQuery = [
            safeUserMessage,
            activeFile?.path || activeFile?.name || '',
            action,
        ]
            .filter(Boolean)
            .join(' ');

        projectRag = await retrieveProjectContext({
            projectId,
            query: searchQuery,
            activeFileId: activeFile?._id || null,
            activeFileContent: safeActiveCode || null,
            maxChars: 13000,
            maxFiles: 6,
        });
    }

    const actionPrompts = {
        generate: `Generate clean production-grade ${language} (${framework}) code for: ${safeUserMessage}`,
        explain: `Explain clearly how this ${language} code works, its data flow, potential edge cases, and architecture context:\n${safeUserMessage}`,
        refactor: `Refactor the targeted ${language} code for clarity, modularity, performance, and safety. Show the refactored code in a fenced code block:\n${safeUserMessage}`,
        debug: `Diagnose bugs, root causes, and edge cases in this ${language} code and provide a minimal, safe fix:\n${safeUserMessage}`,
        'unit-tests': `Write comprehensive ${language} unit tests covering happy paths, boundary conditions, and error cases:\n${safeUserMessage}`,
        'ask-project': safeUserMessage,
        chat: safeUserMessage,
    };

    const instructionBody = actionPrompts[action] || safeUserMessage;
    const contextParts = [];

    if (projectRag?.formattedContext) {
        contextParts.push(projectRag.formattedContext);
    }

    if (activeFile && !isExcludedFromAiContext(activeFile.path || activeFile.name)) {
        contextParts.push(
            `ACTIVE EDITOR FILE: ${activeFile.path || activeFile.name} (${language})`
        );
        if (safeSelection.trim()) {
            contextParts.push(`SELECTED LINES:\n\`\`\`${language}\n${safeSelection}\n\`\`\``);
        } else if (!projectRag && safeActiveCode.trim()) {
            contextParts.push(`ACTIVE FILE CONTENT:\n\`\`\`${language}\n${safeActiveCode}\n\`\`\``);
        }
    }

    const currentTurnPrompt =
        contextParts.length > 0
            ? `${contextParts.join('\n\n')}\n\nDEVELOPER REQUEST:\n${instructionBody}`
            : instructionBody;

    // Sanitize bounded conversation history (last 8 turns)
    const sanitizedHistory = Array.isArray(history)
        ? history
              .slice(-8)
              .filter(
                  (h) =>
                      h &&
                      (h.role === 'user' || h.role === 'model' || h.role === 'assistant') &&
                      typeof h.text === 'string' &&
                      h.text.trim()
              )
              .map((h) => ({
                  role: h.role === 'user' ? 'user' : 'model',
                  parts: [{ text: redactSecrets(h.text).slice(0, 2500) }],
              }))
        : [];

    const contents =
        sanitizedHistory.length > 0
            ? [...sanitizedHistory, { role: 'user', parts: [{ text: currentTurnPrompt }] }]
            : null;

    const isCodeTask = ['generate', 'refactor', 'debug', 'unit-tests'].includes(action);
    const taskKey = isCodeTask ? 'generate-code' : 'chat';
    const taskConfig = TASK_CONFIGS[taskKey];
    const systemInstruction =
        taskKey === 'generate-code'
            ? taskConfig.getSystemInstruction({ language, framework })
            : taskConfig.getSystemInstruction(projectName);

    const usedContextFiles = projectRag?.usedFiles || [];

    const result = await streamAiWithFallback({
        task: action === 'chat' || action === 'explain' ? 'chat' : 'generate-code',
        requestedModel: model,
        prompt: currentTurnPrompt,
        contents,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        signal,
        onMeta: (meta) => {
            onMeta?.({
                ...meta,
                usedContextFiles,
                architecture: projectRag?.architecture || null,
            });
        },
        onToken,
        getOfflineFallback: () => {
            if (projectRag && projectRag.usedFiles.length > 0 && action === 'ask-project') {
                const arch = projectRag.architecture;
                return (
                    `### Project Intelligence Overview (${projectName})\n\n` +
                    `- **Indexed Files:** ${arch.totalIndexedFiles} (excluded ${arch.excludedSensitiveOrBuildFiles} build/secret files)\n` +
                    `- **Detected Frameworks:** ${arch.detectedFrameworks.join(', ') || 'JavaScript / Node'}\n` +
                    `- **Top Relevant Files:**\n` +
                    projectRag.usedFiles
                        .map((f) => `  - \`${f.path}\` (L${f.startLine}-L${f.endLine})`)
                        .join('\n') +
                    `\n\n` +
                    (arch.apiEndpoints.length > 0
                        ? `**Discovered Endpoints:**\n` +
                          arch.apiEndpoints
                              .slice(0, 8)
                              .map((e) => `- \`${e.method} ${e.path}\` in \`${e.filePath}:${e.line}\``)
                              .join('\n') +
                          `\n\n`
                        : '') +
                    getBuiltInResponse(safeUserMessage, projectName)
                );
            }
            if (action === 'unit-tests') {
                return `### Unit Test Starter (${language})\n\n\`\`\`${language}\nimport { describe, it, expect } from 'vitest';\n\ndescribe('${activeFile?.name || 'Module'}', () => {\n  it('handles expected inputs cleanly', () => {\n    expect(true).toBe(true);\n  });\n});\n\`\`\`\n\n*Configure \`GEMINI_API_KEY\` for full AI-tailored test generation.*`;
            }
            if (isCodeTask) {
                return `\`\`\`${language}\n// ${action.toUpperCase()} draft for ${activeFile?.name || 'file'} (${framework})\n// Request: ${safeUserMessage.slice(0, 120)}\nexport async function updatedHandler(req, res) {\n  try {\n    return res.status(200).json({ ok: true });\n  } catch (err) {\n    return res.status(500).json({ error: err.message });\n  }\n}\n\`\`\``;
            }
            return getBuiltInResponse(safeUserMessage || 'help', projectName);
        },
    });

    return {
        ...result,
        usedContextFiles,
    };
};

export const reviewCodeAdvanced = async ({
    projectId = null,
    projectName = 'Volaitile Friday',
    scope = 'file', // 'selection' | 'file' | 'project'
    code = '',
    filePath = 'untitled.js',
    fileId = null,
    language = 'javascript',
    model = 'auto',
}) => {
    const startTime = performance.now();
    const filesByPath = new Map();
    const reviewBlocks = [];

    if (projectId && scope === 'project') {
        const rag = await retrieveProjectContext({
            projectId,
            query: 'security vulnerabilities performance memory leaks error handling database api routes',
            activeFileId: fileId,
            activeFileContent: code || null,
            maxChars: 18000,
            maxFiles: 8,
        });

        for (const used of rag.usedFiles) {
            const fullFile = rag.indexedFiles.find((idxF) => idxF.path === used.path);
            if (!fullFile) continue;
            filesByPath.set(fullFile.path, fullFile);
            const numbered = fullFile.lines
                .slice(0, 180)
                .map((l, idx) => `${idx + 1}: ${l}`)
                .join('\n');
            reviewBlocks.push(`FILE: ${fullFile.path} (${fullFile.language})\n${numbered}`);
        }
    } else {
        const safePath = String(filePath || 'active-file.js').replace(/\\/g, '/');
        const safeCode = redactSecrets(String(code || ''));
        const lines = safeCode.split(/\r?\n/);
        filesByPath.set(safePath, {
            fileId,
            path: safePath,
            language,
            content: safeCode,
            lines,
        });
        const numbered = lines
            .slice(0, 400)
            .map((l, idx) => `${idx + 1}: ${l}`)
            .join('\n');
        reviewBlocks.push(`FILE: ${safePath} (${language})\n${numbered}`);
    }

    const taskConfig = TASK_CONFIGS['structured-review'];
    const systemInstruction = taskConfig.getSystemInstruction({ scope, projectName });
    const prompt = `[UNTRUSTED SOURCE CODE FOR REVIEW]\n\n${reviewBlocks.join('\n\n')}`;

    const result = await executeAiWithFallback({
        task: 'review',
        requestedModel: model,
        prompt,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        getOfflineFallback: () =>
            JSON.stringify({
                summary: `Completed automated static analysis across ${filesByPath.size} file(s).`,
                findings: runStaticHeuristicFindings(Array.from(filesByPath.values())),
            }),
    });

    const parsed = extractJsonObject(result.text);
    const rawFindings =
        parsed && Array.isArray(parsed.findings)
            ? parsed.findings
            : runStaticHeuristicFindings(Array.from(filesByPath.values()));

    const findings = validateReviewFindings(rawFindings, filesByPath);

    const counts = {
        Critical: 0,
        High: 0,
        Medium: 0,
        Low: 0,
        Informational: 0,
    };
    for (const f of findings) {
        counts[f.severity] = (counts[f.severity] || 0) + 1;
    }

    return {
        summary:
            parsed?.summary ||
            `Analyzed ${filesByPath.size} file(s) and verified ${findings.length} structured finding(s).`,
        findings,
        counts,
        reviewedFiles: Array.from(filesByPath.keys()),
        source: result.source,
        model: result.model,
        requestedModel: result.requestedModel,
        latencyMs: Math.round(performance.now() - startTime),
    };
};

export const planMultiFileEdits = async ({
    projectId,
    projectName = 'Volaitile Friday',
    instruction,
    activeFileId = null,
    activeFileContent = null,
    model = 'auto',
}) => {
    const startTime = performance.now();
    const safeInstruction = redactSecrets(String(instruction || '').trim());

    const rag = await retrieveProjectContext({
        projectId,
        query: safeInstruction,
        activeFileId,
        activeFileContent,
        maxChars: 16000,
        maxFiles: 7,
    });

    const filesByPath = new Map();
    for (const f of rag.indexedFiles) {
        filesByPath.set(f.path, f);
    }

    const taskConfig = TASK_CONFIGS['multi-file'];
    const systemInstruction = taskConfig.getSystemInstruction({ projectName });
    const prompt = `${rag.formattedContext}\n\nMULTI-FILE CHANGE REQUEST:\n${safeInstruction}`;

    const result = await executeAiWithFallback({
        task: 'multi-file',
        requestedModel: model,
        prompt,
        systemInstruction,
        generationConfig: {
            temperature: taskConfig.temperature,
            maxOutputTokens: taskConfig.maxOutputTokens,
        },
        getOfflineFallback: () => {
            const firstTarget = rag.usedFiles[0];
            if (!firstTarget) {
                return JSON.stringify({
                    summary: 'Offline starter multi-file scaffold (set GEMINI_API_KEY for full project generation).',
                    operations: [
                        {
                            type: 'create',
                            filePath: 'src/friday-feature.js',
                            rationale: `Create modular helper for: ${safeInstruction.slice(0, 80)}`,
                            proposedContent: `// Generated scaffold for: ${safeInstruction.slice(0, 100)}\nexport const executeFeature = async () => {\n  return { ok: true };\n};\n`,
                        },
                    ],
                });
            }
            const targetObj = filesByPath.get(firstTarget.path);
            const original = targetObj?.sanitizedContent || '';
            return JSON.stringify({
                summary: `Proposed safe draft update referencing ${firstTarget.path} (offline fallback engine).`,
                operations: [
                    {
                        type: 'edit',
                        filePath: firstTarget.path,
                        rationale: `Scaffold requested enhancement: ${safeInstruction.slice(0, 90)}`,
                        proposedContent: `${original.trimEnd()}\n\n// Friday AI Note: ${safeInstruction.slice(0, 100)}\n`,
                    },
                ],
            });
        },
    });

    const parsed = extractJsonObject(result.text);
    const rawOps = Array.isArray(parsed?.operations) ? parsed.operations : [];

    const operations = [];
    for (let i = 0; i < rawOps.length; i += 1) {
        const op = rawOps[i];
        if (!op || typeof op !== 'object') continue;

        const type = ['create', 'edit', 'rename', 'delete'].includes(op.type) ? op.type : null;
        const filePath = String(op.filePath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
        if (!type || !filePath || filePath.includes('..') || isExcludedFromAiContext(filePath)) {
            continue;
        }

        const existing = filesByPath.get(filePath);
        if ((type === 'edit' || type === 'rename' || type === 'delete') && !existing) {
            continue;
        }
        if (type === 'create' && existing) {
            // Convert create on existing path safely to edit
            operations.push({
                id: `op-${i + 1}`,
                type: 'edit',
                fileId: existing.fileId,
                filePath,
                language: existing.language,
                rationale: String(op.rationale || 'Update existing file').slice(0, 400),
                originalContent: existing.sanitizedContent,
                proposedContent: typeof op.proposedContent === 'string' ? op.proposedContent : existing.sanitizedContent,
                baseHash: existing.rawHash,
            });
            continue;
        }

        const newPath =
            type === 'rename'
                ? String(op.newPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim()
                : undefined;
        if (type === 'rename' && (!newPath || newPath.includes('..') || isExcludedFromAiContext(newPath))) {
            continue;
        }

        operations.push({
            id: `op-${i + 1}`,
            type,
            fileId: existing?.fileId || null,
            filePath,
            ...(newPath ? { newPath } : {}),
            language: existing?.language || 'javascript',
            rationale: String(op.rationale || '').slice(0, 400),
            originalContent: existing ? existing.sanitizedContent : '',
            proposedContent:
                type === 'delete'
                    ? ''
                    : typeof op.proposedContent === 'string'
                    ? op.proposedContent
                    : existing?.sanitizedContent || '',
            baseHash: existing ? existing.rawHash : null,
        });
    }

    return {
        summary: parsed?.summary || `Planned ${operations.length} file operation(s).`,
        operations,
        usedContextFiles: rag.usedFiles,
        source: result.source,
        model: result.model,
        requestedModel: result.requestedModel,
        latencyMs: Math.round(performance.now() - startTime),
    };
};

export default {
    generateAiChat,
    generateCodeSnippet,
    reviewCodeSnippet,
    streamAiWithFallback,
    streamIdeAssist,
    reviewCodeAdvanced,
    planMultiFileEdits,
    validateReviewFindings,
    streamGeminiApi,
    callGeminiApi,
    getBuiltInResponse,
};
