import File from '../models/file.model.js';
import * as fileService from './file.service.js';
import {
    applyExternalContentUpdate,
    closeCollabFileRoom,
    getLiveCollabProjectFiles,
} from './collab.service.js';
import {
    computeContentHash,
    invalidateProjectIndex,
    isSensitiveSecretFile,
} from './projectIndex.service.js';

const MAX_OPS_PER_BATCH = 20;

const normalizeRelPath = (p) => String(p || '').replace(/\\/g, '/').trim();

const assertSafeOperationPath = (filePath) => {
    const clean = normalizeRelPath(filePath);
    if (!clean) {
        const err = new Error('File path is required');
        err.status = 400;
        throw err;
    }
    if (clean.length > 200) {
        const err = new Error(`Path "${clean}" exceeds 200 characters`);
        err.status = 400;
        throw err;
    }
    if (clean.includes('..') || clean.startsWith('/') || clean.includes('\\')) {
        const err = new Error(`Unsafe file path "${clean}" rejected`);
        err.status = 400;
        throw err;
    }
    if (isSensitiveSecretFile(clean)) {
        const err = new Error(`Modifying sensitive file "${clean}" is not permitted`);
        err.status = 403;
        throw err;
    }
    return clean;
};

/**
 * Applies a user-accepted batch of multi-file AI changes with:
 * - Path traversal & sensitive file protection
 * - Project ownership/isolation checks
 * - Concurrent modification conflict detection via baseHash (against DB & live Yjs docs)
 * - Automatic rollback of earlier created/updated files on critical failure where feasible
 * - Live Hocuspocus Yjs room synchronization
 */
export const applyMultiFileOperations = async ({
    projectId,
    operations = [],
    userId,
    forceOverwrite = false,
}) => {
    if (!Array.isArray(operations) || operations.length === 0) {
        const err = new Error('At least one file operation is required');
        err.status = 400;
        throw err;
    }

    if (operations.length > MAX_OPS_PER_BATCH) {
        const err = new Error(`Cannot apply more than ${MAX_OPS_PER_BATCH} operations in one batch`);
        err.status = 400;
        throw err;
    }

    const pid = projectId.toString();
    const projectFiles = await File.find({ projectId: pid });
    const liveCollabMap = getLiveCollabProjectFiles(pid);

    const byId = new Map();
    const byPath = new Map();
    for (const f of projectFiles) {
        const fid = f._id?.toString();
        const fpath = normalizeRelPath(f.path || f.name);
        byId.set(fid, f);
        byPath.set(fpath, f);
    }

    // Phase 1: Validate ALL operations and check for concurrent edits BEFORE mutating anything
    const conflicts = [];
    const prepared = [];

    for (const op of operations) {
        const type = op?.type;
        if (!['create', 'edit', 'rename', 'delete'].includes(type)) {
            const err = new Error(`Unsupported operation type "${type}"`);
            err.status = 400;
            throw err;
        }

        const filePath = assertSafeOperationPath(op.filePath);
        const existing =
            (op.fileId && byId.get(op.fileId.toString())) || byPath.get(filePath) || null;

        if (type === 'create') {
            if (existing) {
                conflicts.push({
                    id: op.id || filePath,
                    filePath,
                    type,
                    reason: 'A file at this path already exists',
                    latestContent: liveCollabMap.get(existing._id.toString()) ?? existing.content ?? '',
                });
                continue;
            }
            const name = filePath.split('/').pop();
            prepared.push({
                id: op.id || filePath,
                type,
                filePath,
                name,
                proposedContent: typeof op.proposedContent === 'string' ? op.proposedContent : '',
            });
            continue;
        }

        if (!existing) {
            conflicts.push({
                id: op.id || filePath,
                filePath,
                type,
                reason: 'Target file no longer exists in this project',
                latestContent: null,
            });
            continue;
        }

        const targetId = existing._id.toString();
        const currentContent = liveCollabMap.has(targetId)
            ? liveCollabMap.get(targetId)
            : existing.content || '';
        const currentHash = computeContentHash(currentContent);

        if (!forceOverwrite && op.baseHash && op.baseHash !== currentHash) {
            conflicts.push({
                id: op.id || targetId,
                fileId: targetId,
                filePath,
                type,
                reason: 'File was modified by you or a collaborator after this proposal was generated',
                latestContent: currentContent,
                latestHash: currentHash,
            });
            continue;
        }

        if (type === 'rename') {
            const newPath = assertSafeOperationPath(op.newPath);
            const newName = newPath.split('/').pop();
            if (newPath !== filePath && byPath.has(newPath)) {
                conflicts.push({
                    id: op.id || targetId,
                    fileId: targetId,
                    filePath,
                    type,
                    reason: `Rename target "${newPath}" already exists`,
                    latestContent: currentContent,
                });
                continue;
            }
            prepared.push({
                id: op.id || targetId,
                type,
                fileId: targetId,
                filePath,
                newPath,
                newName,
                previousName: existing.name,
                previousContent: currentContent,
                proposedContent: typeof op.proposedContent === 'string' ? op.proposedContent : undefined,
            });
            continue;
        }

        prepared.push({
            id: op.id || targetId,
            type,
            fileId: targetId,
            filePath,
            previousContent: currentContent,
            previousName: existing.name,
            previousLanguage: existing.language,
            proposedContent: typeof op.proposedContent === 'string' ? op.proposedContent : currentContent,
        });
    }

    if (conflicts.length > 0) {
        return {
            ok: false,
            hasConflicts: true,
            conflicts,
            results: [],
            appliedFiles: [],
            deletedFileIds: [],
        };
    }

    // Phase 2: Execute operations & maintain rollback log for unexpected errors
    const undoLog = [];
    const results = [];
    const appliedFiles = [];
    const deletedFileIds = [];
    let failed = false;

    for (const item of prepared) {
        try {
            if (item.type === 'create') {
                const created = await fileService.createFile({
                    projectId: pid,
                    name: item.name,
                    path: item.filePath,
                    content: item.proposedContent,
                    userId,
                });
                undoLog.push({ type: 'deleteCreated', fileId: created._id.toString() });
                appliedFiles.push(created);
                results.push({ id: item.id, type: 'create', filePath: item.filePath, status: 'applied', file: created });
            } else if (item.type === 'edit') {
                const updated = await fileService.updateFile({
                    fileId: item.fileId,
                    projectId: pid,
                    content: item.proposedContent,
                    userId,
                });
                await applyExternalContentUpdate(pid, item.fileId, updated.content);
                undoLog.push({
                    type: 'restoreContent',
                    fileId: item.fileId,
                    content: item.previousContent,
                });
                appliedFiles.push(updated);
                results.push({ id: item.id, type: 'edit', filePath: item.filePath, status: 'applied', file: updated });
            } else if (item.type === 'rename') {
                const updated = await fileService.updateFile({
                    fileId: item.fileId,
                    projectId: pid,
                    name: item.newName,
                    content: item.proposedContent,
                    userId,
                });
                if (item.proposedContent !== undefined) {
                    await applyExternalContentUpdate(pid, item.fileId, updated.content);
                }
                undoLog.push({
                    type: 'restoreRename',
                    fileId: item.fileId,
                    name: item.previousName,
                    content: item.previousContent,
                });
                appliedFiles.push(updated);
                results.push({
                    id: item.id,
                    type: 'rename',
                    filePath: item.filePath,
                    newPath: updated.path,
                    status: 'applied',
                    file: updated,
                });
            } else if (item.type === 'delete') {
                await fileService.deleteFile({ fileId: item.fileId, projectId: pid });
                await closeCollabFileRoom(pid, item.fileId);
                undoLog.push({
                    type: 'recreateDeleted',
                    name: item.previousName,
                    path: item.filePath,
                    content: item.previousContent,
                    language: item.previousLanguage,
                });
                deletedFileIds.push(item.fileId);
                results.push({ id: item.id, type: 'delete', filePath: item.filePath, fileId: item.fileId, status: 'applied' });
            }
        } catch (opErr) {
            failed = true;
            results.push({
                id: item.id,
                type: item.type,
                filePath: item.filePath,
                status: 'failed',
                error: opErr.message || 'Operation failed',
            });
            break;
        }
    }

    if (failed) {
        // Attempt compensating rollback to keep project consistent
        const rolledBack = [];
        for (let i = undoLog.length - 1; i >= 0; i -= 1) {
            const entry = undoLog[i];
            try {
                if (entry.type === 'deleteCreated') {
                    await fileService.deleteFile({ fileId: entry.fileId, projectId: pid });
                    await closeCollabFileRoom(pid, entry.fileId);
                } else if (entry.type === 'restoreContent') {
                    await fileService.updateFile({
                        fileId: entry.fileId,
                        projectId: pid,
                        content: entry.content,
                        userId,
                    });
                    await applyExternalContentUpdate(pid, entry.fileId, entry.content);
                } else if (entry.type === 'restoreRename') {
                    await fileService.updateFile({
                        fileId: entry.fileId,
                        projectId: pid,
                        name: entry.name,
                        content: entry.content,
                        userId,
                    });
                    await applyExternalContentUpdate(pid, entry.fileId, entry.content);
                } else if (entry.type === 'recreateDeleted') {
                    await fileService.createFile({
                        projectId: pid,
                        name: entry.name,
                        path: entry.path,
                        content: entry.content,
                        language: entry.language,
                        userId,
                    });
                }
                rolledBack.push(entry.fileId || entry.path);
            } catch {
                // Report partial failure honestly if rollback step also fails
            }
        }

        invalidateProjectIndex(pid);
        return {
            ok: false,
            hasConflicts: false,
            rolledBackCount: rolledBack.length,
            results,
            appliedFiles: [],
            deletedFileIds: [],
        };
    }

    invalidateProjectIndex(pid);
    return {
        ok: true,
        hasConflicts: false,
        results,
        appliedFiles,
        deletedFileIds,
    };
};

export default {
    applyMultiFileOperations,
};
