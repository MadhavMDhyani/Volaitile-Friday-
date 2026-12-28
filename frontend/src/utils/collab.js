import { DARK_PALETTE } from '../config/palette';
import { getApiBaseUrl } from '../config/apiBaseUrl.js';

export const COLLABORATOR_PALETTE = [
  DARK_PALETTE.primary,
  '#38BDF8',
  '#F59E0B',
  '#EC4899',
  '#A78BFA',
  '#4ADE80',
  '#FB7185',
  '#2DD4BF',
];

export const buildCollabRoomName = (projectId, fileId) => {
  if (!projectId || !fileId) return '';
  return `project:${projectId}:file:${fileId}`;
};

export const getCollabWebSocketUrl = (readOnlyQuery = false) => {
  const configured = getApiBaseUrl();
  let httpBase = configured;

  if (configured.startsWith('/')) {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost:3000';
    httpBase = `${origin}${configured}`;
  }

  const trimmed = httpBase.replace(/\/+$/, '');
  const wsBase = trimmed.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  const suffix = readOnlyQuery ? '?mode=readonly' : '';
  return `${wsBase}/collab${suffix}`;
};

export const deriveSafeDisplayName = (user) => {
  if (!user) return 'Collaborator';
  if (typeof user.name === 'string' && user.name.trim()) {
    return user.name.trim().slice(0, 24);
  }
  const email = typeof user.email === 'string' ? user.email : '';
  if (email.includes('@')) {
    const localPart = email.split('@')[0].trim();
    if (localPart) return localPart.slice(0, 24);
  }
  const id = String(user._id || user.id || '');
  return id.length >= 4 ? `Dev-${id.slice(-4)}` : 'Collaborator';
};

export const getInitials = (name) => {
  const clean = String(name || 'Dev').trim();
  if (!clean) return 'DV';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
};

export const deriveCollaboratorColor = (userId) => {
  const input = String(userId || '');
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  }
  return COLLABORATOR_PALETTE[Math.abs(hash) % COLLABORATOR_PALETTE.length];
};

export const hexToRgba = (hex, alpha = 0.24) => {
  const normalized = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `color-mix(in srgb, ${DARK_PALETTE.primary} ${Math.round(alpha * 100)}%, transparent)`;
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
};

export const escapeCssContent = (value) =>
  String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ');
