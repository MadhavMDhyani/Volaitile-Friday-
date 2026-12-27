import mongoose from 'mongoose';
import Project from '../models/project.model.js';

/**
 * Shared helper to verify whether a given user is a member of a project.
 * Validates the projectId, finds the project, and checks membership.
 * Returns { ok: true, project } or { ok: false, status, message }.
 */
export const verifyProjectMember = async (projectId, userId) => {
    if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
        return { ok: false, status: 400, message: 'Invalid project ID' };
    }

    if (!userId) {
        return { ok: false, status: 401, message: 'Unauthorized' };
    }

    const project = await Project.findById(projectId);
    if (!project) {
        return { ok: false, status: 404, message: 'Project not found' };
    }

    const currentUserId = userId.toString();
    const isMember = Array.isArray(project.users) && project.users.some((u) => {
        const memberId = u?._id ? u._id.toString() : u.toString();
        return memberId === currentUserId;
    });

    if (!isMember) {
        return { ok: false, status: 403, message: 'You do not have access to this project' };
    }

    return { ok: true, project };
};

/**
 * Middleware to ensure the authenticated user is a member of the project.
 * Validates :projectId (or req.body.projectId for routes like /ai/chat),
 * loads the project, verifies membership, and attaches req.project & req.currentUserId.
 */
export const requireProjectMember = async (req, res, next) => {
    try {
        const projectId = req.params.projectId ?? req.body?.projectId;

        // If on project-optional AI chat/assist/review routes and projectId is not provided, allow proceeding
        if (!projectId) {
            const path = req.path || '';
            if (
                req.baseUrl === '/ai' &&
                (path === '/chat' ||
                    path === '/chat/stream' ||
                    path === '/assist/stream' ||
                    path === '/review/structured')
            ) {
                return next();
            }
            return res.status(400).json({ error: 'Invalid project ID' });
        }

        const currentUserId = req.user?._id ? req.user._id.toString() : (req.user?.id ? req.user.id.toString() : null);
        if (!currentUserId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const result = await verifyProjectMember(projectId, currentUserId);
        if (!result.ok) {
            // Return 400 for bad input, 401 for missing identity;
            // normalize all 403/404 cases to 404 so callers cannot probe
            // whether a project exists by comparing error codes.
            if (result.status === 400) return res.status(400).json({ error: result.message });
            if (result.status === 401) return res.status(401).json({ error: result.message });
            return res.status(404).json({ error: 'Not found' });
        }

        // Populate owner and users so route handlers can use req.project directly
        // without an extra round-trip to the database.
        req.project = await result.project.populate([
            { path: 'owner', select: 'email _id' },
            { path: 'users', select: 'email _id' },
        ]);
        req.currentUserId = currentUserId;
        return next();
    } catch (err) {
        console.error('requireProjectMember error:', err);
        return res.status(500).json({ error: 'Failed to verify project access' });
    }
};

/**
 * Middleware to ensure the authenticated user is the owner of the project.
 */
export const requireProjectOwner = async (req, res, next) => {
    try {
        const projectId = req.params.projectId ?? req.body?.projectId;

        if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).json({ error: 'Invalid project ID' });
        }

        const project = await Project.findById(projectId);
        if (!project) {
            return res.status(404).json({ error: 'Not found' });
        }

        const currentUserId = req.user?._id ? req.user._id.toString() : null;
        if (!currentUserId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const isMember = Array.isArray(project.users) && project.users.some((u) => {
            const memberId = u?._id ? u._id.toString() : u.toString();
            return memberId === currentUserId;
        });

        if (!isMember) {
            return res.status(404).json({ error: 'Not found' });
        }

        const ownerId = project.owner?._id ? project.owner._id.toString() : project.owner?.toString();
        if (ownerId !== currentUserId) {
            return res.status(404).json({ error: 'Not found' });
        }

        req.project = project;
        req.currentUserId = currentUserId;
        return next();
    } catch (err) {
        console.error('requireProjectOwner error:', err);
        return res.status(500).json({ error: 'Failed to verify project ownership' });
    }
};

export default {
    requireProjectMember,
    requireProjectOwner,
};
