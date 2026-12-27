import { WebSocketServer } from 'ws';
import { Hocuspocus } from '@hocuspocus/server';
import { Database } from '@hocuspocus/extension-database';
import * as Y from 'yjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import File from '../models/file.model.js';
import { getAllowedOrigins } from '../config/env.js';
import redisService from './redis.service.js';
import { verifyProjectMember } from '../middleware/projectAccess.js';
import { invalidateProjectIndex } from './projectIndex.service.js';

export const COLLAB_WS_PATH = '/collab';
const ROOM_REGEX = /^project:([0-9a-fA-F]{24}):file:([0-9a-fA-F]{24})$/;
const MAX_CONTENT_BYTES = 200 * 1024; // Matches file.service.js 200KB file limit
const MAX_YJS_STATE_BYTES = 1024 * 1024; // 1MB guard for encoded Yjs state + tombstones

export const COLLABORATOR_PALETTE = [
    '#33BC65',
    '#12DCEF',
    '#F59E0B',
    '#EC4899',
    '#8B5CF6',
    '#3B82F6',
    '#FB7185',
    '#14B8A6',
    '#F97316',
    '#A855F7',
];

let hocuspocusInstance = null;
let wssInstance = null;
let attachedServer = null;
let upgradeHandler = null;

// Track live WebSocket client records for token-expiry, project eviction, and clean shutdown
// Set<{ ws, clientConnection, socketId, userId, projectId, fileId, documentName, expiryTimer }>
const activeConnections = new Set();

// Serialize Mongo persistence writes per documentName so simultaneous flushes never overwrite newer state
const storeQueues = new Map();

export const buildCollabRoomName = (projectId, fileId) => `project:${projectId}:file:${fileId}`;

export const parseCollabRoomName = (documentName) => {
    if (typeof documentName !== 'string') return null;
    const match = ROOM_REGEX.exec(documentName);
    if (!match) return null;
    return {
        projectId: match[1],
        fileId: match[2],
    };
};

export const deriveSafeDisplayName = (email, userId) => {
    if (typeof email === 'string' && email.includes('@')) {
        const localPart = email.split('@')[0].trim();
        if (localPart) {
            return localPart.slice(0, 24);
        }
    }
    const suffix = typeof userId === 'string' && userId.length >= 4 ? userId.slice(-4) : 'user';
    return `Dev-${suffix}`;
};

export const deriveCollaboratorColor = (userId) => {
    const input = String(userId || '');
    let hash = 0;
    for (let i = 0; i < input.length; i += 1) {
        hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
    }
    const idx = Math.abs(hash) % COLLABORATOR_PALETTE.length;
    return COLLABORATOR_PALETTE[idx];
};

const enqueueStore = (documentName, fn) => {
    const prev = storeQueues.get(documentName) || Promise.resolve();
    const next = prev
        .catch(() => {})
        .then(fn)
        .finally(() => {
            if (storeQueues.get(documentName) === next) {
                storeQueues.delete(documentName);
            }
        });
    storeQueues.set(documentName, next);
    return next;
};

const clearRecordTimer = (record) => {
    if (record?.expiryTimer) {
        clearTimeout(record.expiryTimer);
        record.expiryTimer = null;
    }
};

const createCollabError = (message) => {
    const err = new Error(message);
    err.reason = message;
    return err;
};

const checkTokenNotBlacklisted = async (token) => {
    let isBlacklisted = null;
    try {
        isBlacklisted = await redisService.get(token);
    } catch (redisErr) {
        if (process.env.NODE_ENV === 'production') {
            throw createCollabError('Auth service unavailable');
        }
        console.warn('[Collab] Redis unreachable during blacklist check, continuing in dev/test:', redisErr.message);
    }
    if (isBlacklisted) {
        throw createCollabError('Unauthorized');
    }
};

const verifyTokenAndExtractIdentity = async (rawToken) => {
    const token = typeof rawToken === 'string'
        ? rawToken.replace(/^Bearer\s+/i, '').trim()
        : '';

    if (!token) {
        throw createCollabError('Unauthorized');
    }

    await checkTokenNotBlacklisted(token);

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtErr) {
        if (jwtErr?.name === 'TokenExpiredError') {
            throw createCollabError('Session expired');
        }
        throw createCollabError('Unauthorized');
    }

    const userId = (decoded._id || decoded.id)?.toString();
    if (!userId) {
        throw createCollabError('Unauthorized');
    }

    if (decoded.exp && decoded.exp * 1000 <= Date.now()) {
        throw createCollabError('Session expired');
    }

    return { decoded, userId, token };
};

const isUserReadOnlyForProject = (project, userId, requestParameters) => {
    if (requestParameters?.get?.('mode') === 'readonly') {
        return true;
    }
    if (Array.isArray(project?.readOnlyUsers)) {
        return project.readOnlyUsers.some((u) => (u?._id ? u._id.toString() : u?.toString()) === userId);
    }
    return false;
};

const createHeadersFromNodeRequest = (request) => {
    const headers = new Headers();
    const rawHeaders = request?.headers || {};
    for (const [key, value] of Object.entries(rawHeaders)) {
        if (Array.isArray(value)) {
            headers.set(key, value.join(', '));
        } else if (typeof value === 'string') {
            headers.set(key, value);
        }
    }
    return headers;
};

export const createHocuspocusInstance = (overrides = {}) => {
    return new Hocuspocus({
        name: 'volaitile-friday-collab',
        quiet: process.env.NODE_ENV === 'test',
        debounce: 1000,
        maxDebounce: 4000,
        unloadImmediately: true,
        timeout: 30000,
        authenticationTimeout: 10000,
        extensions: [
            new Database({
                fetch: async ({ documentName }) => {
                    const parsed = parseCollabRoomName(documentName);
                    if (!parsed) return null;

                    const file = await File.findOne({
                        _id: parsed.fileId,
                        projectId: parsed.projectId,
                    }).select('+yjsState content');

                    if (!file) {
                        throw new Error('File not found');
                    }

                    if (file.yjsState && file.yjsState.length > 0) {
                        return new Uint8Array(file.yjsState);
                    }

                    // Bootstrap initial Y.Doc state from existing plain-text File.content
                    const seedDoc = new Y.Doc();
                    try {
                        if (typeof file.content === 'string' && file.content.length > 0) {
                            seedDoc.getText('monaco').insert(0, file.content);
                        }
                        return Y.encodeStateAsUpdate(seedDoc);
                    } finally {
                        seedDoc.destroy();
                    }
                },
                store: async ({ documentName, state, document, context }) => {
                    const parsed = parseCollabRoomName(documentName);
                    if (!parsed) return;

                    const text = document.getText('monaco').toString();
                    if (Buffer.byteLength(text, 'utf8') > MAX_CONTENT_BYTES) {
                        console.warn(`[Collab] Skipping persistence for ${documentName}: content exceeds 200KB`);
                        return;
                    }
                    if (state && state.byteLength > MAX_YJS_STATE_BYTES) {
                        console.warn(`[Collab] Skipping persistence for ${documentName}: Yjs state exceeds 1MB`);
                        return;
                    }

                    await enqueueStore(documentName, async () => {
                        const updateFields = {
                            content: text,
                            yjsState: Buffer.from(state),
                        };
                        if (context?.user?.id && mongoose.Types.ObjectId.isValid(context.user.id)) {
                            updateFields.updatedBy = context.user.id;
                        }

                        await File.findOneAndUpdate(
                            { _id: parsed.fileId, projectId: parsed.projectId },
                            {
                                $set: updateFields,
                                $inc: { yjsVersion: 1 },
                            }
                        );
                        invalidateProjectIndex(parsed.projectId);
                    });
                },
            }),
        ],
        async onAuthenticate(data) {
            const parsed = parseCollabRoomName(data.documentName);
            if (!parsed) {
                throw createCollabError('Invalid collaboration room');
            }

            const { decoded, userId } = await verifyTokenAndExtractIdentity(data.token);

            const memberCheck = await verifyProjectMember(parsed.projectId, userId);
            if (!memberCheck.ok) {
                throw createCollabError(memberCheck.status === 400 ? memberCheck.message : 'Forbidden');
            }

            const file = await File.findOne({
                _id: parsed.fileId,
                projectId: parsed.projectId,
            }).select('_id projectId');

            if (!file) {
                throw createCollabError('File not found');
            }

            const readOnly = isUserReadOnlyForProject(
                memberCheck.project,
                userId,
                data.requestParameters
            );

            if (readOnly) {
                data.connectionConfig.readOnly = true;
            }

            const safeUser = {
                id: userId,
                name: deriveSafeDisplayName(decoded.email, userId),
                color: deriveCollaboratorColor(userId),
                readOnly,
            };

            data.context.user = safeUser;
            data.context.projectId = parsed.projectId;
            data.context.fileId = parsed.fileId;
            data.context.documentName = data.documentName;
            data.context.tokenExp = decoded.exp || null;

            const record = data.context?._connectionRecord;
            if (record) {
                record.userId = userId;
                record.projectId = parsed.projectId;
                record.fileId = parsed.fileId;
                record.documentName = data.documentName;

                clearRecordTimer(record);
                if (decoded.exp) {
                    const msUntilExpiry = decoded.exp * 1000 - Date.now();
                    if (msUntilExpiry > 0 && msUntilExpiry < 2_147_483_647) {
                        record.expiryTimer = setTimeout(() => {
                            try {
                                if (record.ws.readyState === record.ws.OPEN) {
                                    record.ws.close(4401, 'Session expired');
                                }
                            } catch {
                                // ignore close error
                            }
                        }, msUntilExpiry);
                        if (typeof record.expiryTimer.unref === 'function') {
                            record.expiryTimer.unref();
                        }
                    }
                }
            }
        },
        async onTokenSync(data) {
            const { decoded, userId } = await verifyTokenAndExtractIdentity(data.token);
            if (data.context?.user?.id && data.context.user.id !== userId) {
                throw createCollabError('Unauthorized');
            }

            const parsed = parseCollabRoomName(data.documentName);
            if (!parsed) {
                throw createCollabError('Invalid collaboration room');
            }

            const memberCheck = await verifyProjectMember(parsed.projectId, userId);
            if (!memberCheck.ok) {
                throw createCollabError('Forbidden');
            }

            const readOnly = isUserReadOnlyForProject(
                memberCheck.project,
                userId,
                data.requestParameters
            );
            data.connectionConfig.readOnly = readOnly;
            if (data.context?.user) {
                data.context.user.readOnly = readOnly;
            }
            data.context.tokenExp = decoded.exp || null;
        },
        async beforeHandleAwareness({ states, context }) {
            // Never allow unauthenticated or spoofed client metadata in awareness broadcasts
            if (!context?.user) {
                states.clear();
                return;
            }

            for (const [clientId, state] of states.entries()) {
                if (!state || typeof state !== 'object') {
                    states.delete(clientId);
                    continue;
                }

                const requestedStatus = state.user?.status;
                const status = requestedStatus === 'editing' && !context.user.readOnly
                    ? 'editing'
                    : 'viewing';

                const sanitized = {
                    user: {
                        id: context.user.id,
                        name: context.user.name,
                        color: context.user.color,
                        status,
                        readOnly: Boolean(context.user.readOnly),
                    },
                };

                if (Object.prototype.hasOwnProperty.call(state, 'selection')) {
                    const sel = state.selection;
                    if (sel === null || (typeof sel === 'object' && sel !== null)) {
                        sanitized.selection = sel;
                    }
                }

                states.set(clientId, sanitized);
            }
        },
        ...overrides,
    });
};

export const initCollab = (server, options = {}) => {
    if (hocuspocusInstance) {
        return { hocuspocus: hocuspocusInstance, wss: wssInstance };
    }

    const allowedOrigins = getAllowedOrigins();
    hocuspocusInstance = createHocuspocusInstance(options);
    wssInstance = new WebSocketServer({
        noServer: true,
        maxPayload: 512 * 1024,
    });
    attachedServer = server;

    wssInstance.on('connection', (ws, request) => {
        const record = {
            ws,
            userId: null,
            projectId: null,
            fileId: null,
            documentName: null,
            expiryTimer: null,
        };
        activeConnections.add(record);

        const requestShim = {
            url: request.url || COLLAB_WS_PATH,
            headers: createHeadersFromNodeRequest(request),
        };

        const clientConnection = hocuspocusInstance.handleConnection(ws, requestShim, {
            _connectionRecord: record,
        });

        ws.on('message', (data) => {
            try {
                const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
                clientConnection.handleMessage(payload);
            } catch (err) {
                console.error('[Collab] Error handling WebSocket message:', err);
            }
        });

        ws.on('pong', () => {
            try {
                clientConnection.touch();
            } catch {
                // ignore
            }
        });

        ws.on('close', (code, reason) => {
            clearRecordTimer(record);
            activeConnections.delete(record);
            try {
                clientConnection.handleClose({
                    code: typeof code === 'number' ? code : 1000,
                    reason: reason ? reason.toString() : '',
                });
            } catch (err) {
                console.error('[Collab] Error handling WebSocket close:', err);
            }
        });

        ws.on('error', (err) => {
            clearRecordTimer(record);
            activeConnections.delete(record);
            if (process.env.NODE_ENV !== 'test') {
                console.warn('[Collab] WebSocket error:', err.message);
            }
        });
    });

    upgradeHandler = (request, socket, head) => {
        let pathname = '/';
        try {
            const parsedUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
            pathname = parsedUrl.pathname;
        } catch {
            socket.destroy();
            return;
        }

        if (pathname !== COLLAB_WS_PATH) {
            return;
        }

        const origin = request.headers.origin;
        if (origin && !allowedOrigins.includes(origin) && !allowedOrigins.includes('*')) {
            socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
        }

        wssInstance.handleUpgrade(request, socket, head, (ws) => {
            wssInstance.emit('connection', ws, request);
        });
    };

    server.on('upgrade', upgradeHandler);

    return { hocuspocus: hocuspocusInstance, wss: wssInstance };
};

export const getHocuspocus = () => hocuspocusInstance;

export const getLiveCollabProjectFiles = (projectId) => {
    const liveMap = new Map();
    if (!hocuspocusInstance || !projectId) return liveMap;
    const prefix = `project:${projectId}:file:`;
    for (const [docName, doc] of hocuspocusInstance.documents.entries()) {
        if (docName.startsWith(prefix)) {
            const fileId = docName.slice(prefix.length);
            liveMap.set(fileId, doc.getText('monaco').toString());
        }
    }
    return liveMap;
};

export const applyExternalContentUpdate = async (projectId, fileId, content) => {
    if (!hocuspocusInstance || !projectId || !fileId || typeof content !== 'string') {
        return false;
    }

    const roomName = buildCollabRoomName(projectId, fileId);
    const doc = hocuspocusInstance.documents.get(roomName);
    if (!doc) {
        return false;
    }

    const ytext = doc.getText('monaco');
    if (ytext.toString() !== content) {
        doc.transact(() => {
            ytext.delete(0, ytext.length);
            ytext.insert(0, content);
        }, 'rest-sync');
    }
    return true;
};

export const closeCollabFileRoom = async (projectId, fileId) => {
    if (!hocuspocusInstance || !projectId || !fileId) return;
    const roomName = buildCollabRoomName(projectId, fileId);

    for (const record of activeConnections) {
        if (record.documentName === roomName) {
            clearRecordTimer(record);
            try {
                if (record.ws.readyState === record.ws.OPEN) {
                    record.ws.close(4404, 'File deleted');
                }
            } catch {
                // ignore
            }
        }
    }

    try {
        hocuspocusInstance.closeConnections(roomName);
    } catch (err) {
        console.error('[Collab] closeCollabFileRoom error:', err);
    }
};

export const closeCollabProjectRooms = async (projectId) => {
    if (!hocuspocusInstance || !projectId) return;
    const targetProject = projectId.toString();
    const roomNames = new Set();

    for (const record of activeConnections) {
        if (record.projectId === targetProject) {
            if (record.documentName) roomNames.add(record.documentName);
            clearRecordTimer(record);
            try {
                if (record.ws.readyState === record.ws.OPEN) {
                    record.ws.close(4404, 'Project deleted');
                }
            } catch {
                // ignore
            }
        }
    }

    for (const docName of hocuspocusInstance.documents.keys()) {
        if (docName.startsWith(`project:${targetProject}:file:`)) {
            roomNames.add(docName);
        }
    }

    for (const roomName of roomNames) {
        try {
            hocuspocusInstance.closeConnections(roomName);
        } catch (err) {
            console.error('[Collab] closeCollabProjectRooms error:', err);
        }
    }
};

export const evictCollabProjectUser = async (projectId, userId) => {
    if (!hocuspocusInstance || !projectId || !userId) return;
    const targetProject = projectId.toString();
    const targetUser = userId.toString();

    for (const record of activeConnections) {
        if (record.projectId === targetProject && record.userId === targetUser) {
            clearRecordTimer(record);
            try {
                if (record.ws.readyState === record.ws.OPEN) {
                    record.ws.close(4403, 'Access revoked');
                } else {
                    record.ws.terminate?.();
                }
            } catch {
                // ignore
            }
        }
    }
};

export const destroyCollab = async () => {
    for (const record of activeConnections) {
        clearRecordTimer(record);
        try {
            record.ws.close(1001, 'Server shutting down');
        } catch {
            // ignore
        }
    }
    activeConnections.clear();

    if (attachedServer && upgradeHandler) {
        attachedServer.off('upgrade', upgradeHandler);
    }
    attachedServer = null;
    upgradeHandler = null;

    if (hocuspocusInstance) {
        const instance = hocuspocusInstance;
        hocuspocusInstance = null;
        try {
            await instance.destroy();
        } catch (err) {
            console.error('[Collab] Error destroying Hocuspocus:', err);
        }
    }

    if (wssInstance) {
        const wss = wssInstance;
        wssInstance = null;
        await new Promise((resolve) => {
            try {
                for (const client of wss.clients) {
                    try {
                        client.terminate();
                    } catch {
                        // ignore
                    }
                }
                wss.close(() => resolve());
            } catch {
                resolve();
            }
        });
    }

    // Drain any queued store writes before returning
    await Promise.allSettled(Array.from(storeQueues.values()));
    storeQueues.clear();
};

export default {
    COLLAB_WS_PATH,
    buildCollabRoomName,
    parseCollabRoomName,
    initCollab,
    getHocuspocus,
    applyExternalContentUpdate,
    closeCollabFileRoom,
    closeCollabProjectRooms,
    evictCollabProjectUser,
    destroyCollab,
};
