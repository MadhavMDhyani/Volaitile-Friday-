import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import http from 'http';
import jwt from 'jsonwebtoken';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import { readAuthMessage, writeAuthentication } from '@hocuspocus/common';
import { io as SocketClient } from 'socket.io-client';
import app from '../app.js';
import { initSocket } from '../service/socket.service.js';
import {
    initCollab,
    destroyCollab,
    buildCollabRoomName,
    parseCollabRoomName,
    evictCollabProjectUser,
    closeCollabFileRoom,
    applyExternalContentUpdate,
} from '../service/collab.service.js';
import redisService from '../service/redis.service.js';
import Project from '../models/project.model.js';
import File from '../models/file.model.js';

const JWT_SECRET =
    process.env.JWT_SECRET || 'volatile_friday_jwt_secure_secret_key_production_grade_32_chars_ok';

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const MSG_AUTH = 2;

const createTestCollabClient = ({ url, documentName, token }) => {
    const ydoc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(ydoc);
    const ws = new WebSocket(url);

    let authResolve;
    let authReject;
    const authPromise = new Promise((res, rej) => {
        authResolve = res;
        authReject = rej;
    });

    let syncedResolve;
    const syncedPromise = new Promise((res) => {
        syncedResolve = res;
    });

    let closeInfo = null;
    const closePromise = new Promise((res) => {
        ws.on('close', (code, reason) => {
            closeInfo = { code, reason: reason?.toString() || '' };
            res(closeInfo);
        });
    });

    const remoteAwarenessStates = () => Array.from(awareness.getStates().entries());

    const sendFrame = (encoder) => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(encoding.toUint8Array(encoder));
        }
    };

    const docUpdateHandler = (update, origin) => {
        if (origin === 'remote') return;
        const enc = encoding.createEncoder();
        encoding.writeVarString(enc, documentName);
        encoding.writeVarUint(enc, MSG_SYNC);
        syncProtocol.writeUpdate(enc, update);
        sendFrame(enc);
    };
    ydoc.on('update', docUpdateHandler);

    const awarenessUpdateHandler = ({ added, updated, removed }, origin) => {
        if (origin === 'remote') return;
        const changed = added.concat(updated).concat(removed);
        const enc = encoding.createEncoder();
        encoding.writeVarString(enc, documentName);
        encoding.writeVarUint(enc, MSG_AWARENESS);
        encoding.writeVarUint8Array(
            enc,
            awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
        );
        sendFrame(enc);
    };
    awareness.on('update', awarenessUpdateHandler);

    ws.on('open', () => {
        if (token !== undefined) {
            const authEnc = encoding.createEncoder();
            encoding.writeVarString(authEnc, documentName);
            encoding.writeVarUint(authEnc, MSG_AUTH);
            writeAuthentication(authEnc, token);
            sendFrame(authEnc);
        }

        const syncEnc = encoding.createEncoder();
        encoding.writeVarString(syncEnc, documentName);
        encoding.writeVarUint(syncEnc, MSG_SYNC);
        syncProtocol.writeSyncStep1(syncEnc, ydoc);
        sendFrame(syncEnc);
    });

    ws.on('message', (raw) => {
        const dec = decoding.createDecoder(new Uint8Array(raw));
        decoding.readVarString(dec); // documentName
        const msgType = decoding.readVarUint(dec);

        if (msgType === MSG_AUTH) {
            readAuthMessage(
                dec,
                () => {
                    if (token !== undefined) {
                        const authEnc = encoding.createEncoder();
                        encoding.writeVarString(authEnc, documentName);
                        encoding.writeVarUint(authEnc, MSG_AUTH);
                        writeAuthentication(authEnc, token);
                        sendFrame(authEnc);
                    }
                },
                (reason) => {
                    authReject(new Error(reason));
                },
                (scope) => {
                    authResolve({ scope });
                }
            );
            return;
        }

        if (msgType === MSG_SYNC) {
            const reply = encoding.createEncoder();
            encoding.writeVarString(reply, documentName);
            encoding.writeVarUint(reply, MSG_SYNC);
            const headerLen = encoding.length(reply);
            const syncMsgType = syncProtocol.readSyncMessage(dec, reply, ydoc, 'remote');
            if (encoding.length(reply) > headerLen) {
                sendFrame(reply);
            }
            if (syncMsgType === syncProtocol.messageYjsSyncStep2) {
                syncedResolve(true);
            }
            return;
        }

        if (msgType === MSG_AWARENESS) {
            awarenessProtocol.applyAwarenessUpdate(
                awareness,
                decoding.readVarUint8Array(dec),
                'remote'
            );
        }
    });

    ws.on('error', (err) => {
        authReject(err);
    });

    const destroy = () => {
        ydoc.off('update', docUpdateHandler);
        awareness.off('update', awarenessUpdateHandler);
        awareness.destroy();
        ydoc.destroy();
        try {
            ws.terminate();
        } catch {
            // ignore
        }
    };

    return {
        ws,
        ydoc,
        awareness,
        authPromise,
        syncedPromise,
        closePromise,
        getCloseInfo: () => closeInfo,
        remoteAwarenessStates,
        destroy,
    };
};

describe('Hocuspocus + Yjs Collaboration Security & Sync Tests', () => {
    let server;
    let ioServer;
    let port;
    let wsBaseUrl;
    let httpBaseUrl;

    const ownerId = '65f1a2b3c4d5e6f7a8b9c001';
    const memberId = '65f1a2b3c4d5e6f7a8b9c002';
    const outsiderId = '65f1a2b3c4d5e6f7a8b9c003';
    const projectId = '65f1a2b3c4d5e6f7a8b9c0aa';
    const fileId = '65f1a2b3c4d5e6f7a8b9c0bb';
    const secondFileId = '65f1a2b3c4d5e6f7a8b9c0cc';

    const roomName = buildCollabRoomName(projectId, fileId);
    const secondRoomName = buildCollabRoomName(projectId, secondFileId);

    const ownerToken = jwt.sign(
        { _id: ownerId, email: 'alice.owner@secretdomain.com' },
        JWT_SECRET,
        { expiresIn: '1h' }
    );
    const memberToken = jwt.sign(
        { _id: memberId, email: 'bob.member@secretdomain.com' },
        JWT_SECRET,
        { expiresIn: '1h' }
    );
    const outsiderToken = jwt.sign(
        { _id: outsiderId, email: 'eve.outsider@secretdomain.com' },
        JWT_SECRET,
        { expiresIn: '1h' }
    );
    const expiredToken = jwt.sign(
        { _id: ownerId, email: 'alice.owner@secretdomain.com' },
        JWT_SECRET,
        { expiresIn: '-10s' }
    );

    // In-memory store backing mocked File queries
    let fileStore;

    beforeAll(async () => {
        server = http.createServer(app);
        ioServer = initSocket(server);
        initCollab(server, {
            debounce: 80,
            maxDebounce: 250,
            quiet: true,
        });

        await new Promise((resolve) => {
            server.listen(0, '127.0.0.1', () => {
                port = server.address().port;
                wsBaseUrl = `ws://127.0.0.1:${port}/collab`;
                httpBaseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    afterAll(async () => {
        await destroyCollab();
        if (ioServer) {
            await new Promise((resolve) => ioServer.close(resolve));
        }
        if (server?.listening) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    beforeEach(() => {
        vi.restoreAllMocks();
        fileStore = new Map([
            [
                fileId,
                {
                    _id: fileId,
                    projectId,
                    name: 'index.js',
                    path: 'src/index.js',
                    content: 'const initial = true;\n',
                    yjsState: null,
                    yjsVersion: 0,
                },
            ],
            [
                secondFileId,
                {
                    _id: secondFileId,
                    projectId,
                    name: 'utils.js',
                    path: 'src/utils.js',
                    content: 'export const util = 1;\n',
                    yjsState: null,
                    yjsVersion: 0,
                },
            ],
        ]);

        vi.spyOn(redisService, 'get').mockResolvedValue(null);

        vi.spyOn(Project, 'findById').mockImplementation(async (id) => {
            if (id?.toString() === projectId) {
                return {
                    _id: projectId,
                    owner: ownerId,
                    users: [ownerId, memberId],
                };
            }
            return null;
        });

        vi.spyOn(File, 'findOne').mockImplementation((query) => ({
            select: async () => {
                const f = fileStore.get(query?._id?.toString());
                if (!f || (query?.projectId && f.projectId !== query.projectId.toString())) {
                    return null;
                }
                return { ...f };
            },
        }));

        vi.spyOn(File, 'findOneAndUpdate').mockImplementation(async (query, update) => {
            const f = fileStore.get(query?._id?.toString());
            if (!f || (query?.projectId && f.projectId !== query.projectId.toString())) {
                return null;
            }
            if (update?.$set) {
                Object.assign(f, update.$set);
            }
            if (update?.$inc?.yjsVersion) {
                f.yjsVersion += update.$inc.yjsVersion;
            }
            return { ...f };
        });
    });

    it('parses valid collaboration room names and rejects malformed ones', () => {
        expect(parseCollabRoomName(roomName)).toEqual({ projectId, fileId });
        expect(parseCollabRoomName('arbitrary-room-name')).toBeNull();
        expect(parseCollabRoomName(`project:${projectId}:file:not-an-objectid`)).toBeNull();
    });

    it('coexists with Socket.IO on the same HTTP server without breaking Socket.IO upgrades', async () => {
        const socket = SocketClient(httpBaseUrl, {
            transports: ['websocket'],
            auth: { token: ownerToken },
        });

        await new Promise((resolve, reject) => {
            socket.on('connect', resolve);
            socket.on('connect_error', reject);
        });

        expect(socket.connected).toBe(true);
        socket.disconnect();
    });

    it('rejects unauthenticated, blacklisted, expired, outsider, and invalid-room connections', async () => {
        // 1. Empty token
        const emptyClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: '',
        });
        await expect(emptyClient.authPromise).rejects.toThrow();
        emptyClient.destroy();

        // 2. Expired token
        const expiredClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: expiredToken,
        });
        await expect(expiredClient.authPromise).rejects.toThrow(/Session expired/i);
        expiredClient.destroy();

        // 3. Outsider (non-project member)
        const outsiderClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: outsiderToken,
        });
        await expect(outsiderClient.authPromise).rejects.toThrow(/Forbidden/i);
        outsiderClient.destroy();

        // 4. Malformed room name
        const badRoomClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: 'hacked:room',
            token: ownerToken,
        });
        await expect(badRoomClient.authPromise).rejects.toThrow(/Invalid collaboration room/i);
        badRoomClient.destroy();

        // 5. Blacklisted token
        vi.spyOn(redisService, 'get').mockResolvedValueOnce('blacklisted');
        const blacklistedClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: ownerToken,
        });
        await expect(blacklistedClient.authPromise).rejects.toThrow(/Unauthorized/i);
        blacklistedClient.destroy();
    });

    it('synchronizes concurrent edits between two collaborators without overwriting each other and persists Yjs state', async () => {
        const clientA = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: ownerToken,
        });
        const clientB = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: memberToken,
        });

        await Promise.all([clientA.authPromise, clientB.authPromise]);
        await Promise.all([clientA.syncedPromise, clientB.syncedPromise]);

        expect(clientA.ydoc.getText('monaco').toString()).toBe('const initial = true;\n');
        expect(clientB.ydoc.getText('monaco').toString()).toBe('const initial = true;\n');

        // Concurrent disjoint edits at start vs end
        clientA.ydoc.transact(() => {
            clientA.ydoc.getText('monaco').insert(0, '// Header A\n');
        });
        clientB.ydoc.transact(() => {
            const len = clientB.ydoc.getText('monaco').length;
            clientB.ydoc.getText('monaco').insert(len, '// Footer B\n');
        });

        await vi.waitFor(() => {
            const textA = clientA.ydoc.getText('monaco').toString();
            const textB = clientB.ydoc.getText('monaco').toString();
            expect(textA).toContain('// Header A\n');
            expect(textA).toContain('// Footer B\n');
            expect(textB).toBe(textA);
        });

        // Wait for debounced Database.store persistence
        await vi.waitFor(() => {
            const stored = fileStore.get(fileId);
            expect(stored.yjsVersion).toBeGreaterThanOrEqual(1);
            expect(stored.yjsState).toBeTruthy();
            expect(stored.content).toContain('// Header A\n');
            expect(stored.content).toContain('// Footer B\n');
        });

        clientA.destroy();
        clientB.destroy();
    });

    it('isolates different file rooms and restores saved Yjs state on reconnect', async () => {
        const client1 = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: ownerToken,
        });
        const client2 = createTestCollabClient({
            url: wsBaseUrl,
            documentName: secondRoomName,
            token: memberToken,
        });

        await Promise.all([client1.syncedPromise, client2.syncedPromise]);

        client1.ydoc.transact(() => {
            client1.ydoc.getText('monaco').insert(0, '// File One Edit\n');
        });

        await vi.waitFor(() => {
            expect(fileStore.get(fileId).content).toContain('// File One Edit\n');
        });

        expect(client2.ydoc.getText('monaco').toString()).toBe('export const util = 1;\n');
        client1.destroy();
        client2.destroy();

        // Reconnect new client to room 1 and verify restored state from yjsState
        const reconnected = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: memberToken,
        });
        await reconnected.syncedPromise;
        expect(reconnected.ydoc.getText('monaco').toString()).toContain('// File One Edit\n');
        reconnected.destroy();
    });

    it('sanitizes awareness metadata to prevent user spoofing or email leakage and enforces read-only mode', async () => {
        const reader = createTestCollabClient({
            url: `${wsBaseUrl}?mode=readonly`,
            documentName: roomName,
            token: memberToken,
        });
        const writer = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: ownerToken,
        });

        const [readerAuth] = await Promise.all([reader.authPromise, writer.authPromise]);
        expect(readerAuth.scope).toBe('readonly');
        await Promise.all([reader.syncedPromise, writer.syncedPromise]);

        // Reader attempts to spoof identity, leak email, and set status='editing'
        reader.awareness.setLocalState({
            user: {
                id: 'spoofed-id',
                name: 'SpoofedAdmin',
                email: 'leak@secretdomain.com',
                color: '#000000',
                status: 'editing',
            },
        });

        await vi.waitFor(() => {
            const writerView = writer.remoteAwarenessStates();
            const peerEntry = writerView.find(([cid]) => cid !== writer.ydoc.clientID);
            expect(peerEntry).toBeDefined();
            const [, peerState] = peerEntry;
            expect(peerState.user.id).toBe(memberId);
            expect(peerState.user.name).toBe('bob.member');
            expect(peerState.user.email).toBeUndefined();
            expect(peerState.user.readOnly).toBe(true);
            expect(peerState.user.status).toBe('viewing');
        });

        // Reader attempts unauthorized Yjs write — server must ignore it in readOnly mode
        reader.ydoc.transact(() => {
            reader.ydoc.getText('monaco').insert(0, 'MALICIOUS_READONLY_WRITE ');
        });

        await new Promise((r) => setTimeout(r, 120));
        expect(writer.ydoc.getText('monaco').toString()).not.toContain('MALICIOUS_READONLY_WRITE');

        reader.destroy();
        writer.destroy();
    });

    it('evicts removed project members and closes deleted file rooms immediately', async () => {
        const memberClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: memberToken,
        });
        await memberClient.syncedPromise;

        await evictCollabProjectUser(projectId, memberId);
        const evictionClose = await memberClient.closePromise;
        expect(evictionClose.code).toBe(4403);
        memberClient.destroy();

        const ownerClient = createTestCollabClient({
            url: wsBaseUrl,
            documentName: roomName,
            token: ownerToken,
        });
        await ownerClient.syncedPromise;

        // Verify REST content update syncs into active room
        const applied = await applyExternalContentUpdate(projectId, fileId, '// Updated via REST\n');
        expect(applied).toBe(true);
        await vi.waitFor(() => {
            expect(ownerClient.ydoc.getText('monaco').toString()).toBe('// Updated via REST\n');
        });

        await closeCollabFileRoom(projectId, fileId);
        const fileClose = await ownerClient.closePromise;
        expect(fileClose.code).toBe(4404);
        ownerClient.destroy();
    });
});
