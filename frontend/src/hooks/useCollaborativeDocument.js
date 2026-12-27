import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import {
  buildCollabRoomName,
  deriveCollaboratorColor,
  deriveSafeDisplayName,
  escapeCssContent,
  getCollabWebSocketUrl,
  getInitials,
  hexToRgba,
} from '../utils/collab';

const EDITING_IDLE_TIMEOUT_MS = 2500;
const STYLE_TAG_ID = 'vf-collab-awareness-styles';

const INITIAL_ROOM_STATE = {
  roomKey: null,
  status: 'connecting', // 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  isSynced: false,
  hasUnsyncedChanges: false,
  serverReadOnly: false,
  collaborators: [],
  authError: null,
};

const extractCollaboratorsFromAwareness = (awareness, localClientId) => {
  if (!awareness) return [];
  const states = awareness.getStates();
  const list = [];

  states.forEach((state, clientId) => {
    if (!state || typeof state !== 'object' || !state.user) return;
    const isSelf = clientId === localClientId;
    const rawName = deriveSafeDisplayName({ name: state.user.name, _id: state.user.id });
    const color = state.user.color || deriveCollaboratorColor(state.user.id || clientId);

    list.push({
      clientId,
      userId: String(state.user.id || clientId),
      name: rawName,
      initials: getInitials(rawName),
      color,
      status: state.user.status === 'editing' && !state.user.readOnly ? 'editing' : 'viewing',
      readOnly: Boolean(state.user.readOnly),
      hasCursor: Boolean(state.selection && state.selection.head),
      isSelf,
    });
  });

  // Sort: self first, then editing before viewing, then alphabetical
  list.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (a.status !== b.status) return a.status === 'editing' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return list;
};

const syncAwarenessCursorStyles = (collaborators) => {
  if (typeof document === 'undefined') return;
  let styleEl = document.getElementById(STYLE_TAG_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_TAG_ID;
    document.head.appendChild(styleEl);
  }

  const rules = collaborators
    .filter((c) => !c.isSelf)
    .map((c) => {
      const cid = Number(c.clientId);
      if (!Number.isFinite(cid)) return '';
      const bg = hexToRgba(c.color, 0.22);
      const label = escapeCssContent(c.name);
      return `
.yRemoteSelection-${cid} {
  background-color: ${bg};
  border-radius: 2px;
}
.yRemoteSelectionHead-${cid} {
  border-left-color: ${c.color};
}
.yRemoteSelectionHead-${cid}::after {
  content: "${label}";
  background-color: ${c.color};
  color: var(--bg);
}`;
    })
    .filter(Boolean)
    .join('\n');

  styleEl.textContent = rules;
};

export const useCollaborativeDocument = ({
  projectId,
  fileId,
  user,
  localReadOnly = false,
  enabled = true,
  onRemoteContentUpdate,
  onAuthError,
  onRoomClosed,
}) => {
  const roomName = useMemo(
    () => (enabled && projectId && fileId ? buildCollabRoomName(projectId, fileId) : null),
    [enabled, projectId, fileId]
  );

  const userId = user?._id ? String(user._id) : user?.id ? String(user.id) : null;
  const displayName = useMemo(() => deriveSafeDisplayName(user), [user]);
  const userColor = useMemo(() => deriveCollaboratorColor(userId || 'anon'), [userId]);

  const [roomState, setRoomState] = useState(INITIAL_ROOM_STATE);
  const [collabBindings, setCollabBindings] = useState(null);
  const [localReadOnlyPref, setLocalReadOnlyPref] = useState(localReadOnly);

  const providerRef = useRef(null);
  const ydocRef = useRef(null);
  const hasConnectedOnceRef = useRef(false);
  const editingTimerRef = useRef(null);
  const callbacksRef = useRef({
    onRemoteContentUpdate,
    onAuthError,
    onRoomClosed,
  });

  useEffect(() => {
    callbacksRef.current = {
      onRemoteContentUpdate,
      onAuthError,
      onRoomClosed,
    };
  }, [onRemoteContentUpdate, onAuthError, onRoomClosed]);

  // Keep localReadOnly state aligned when parent explicitly changes prop
  const effectiveReadOnly = Boolean(
    localReadOnlyPref ||
      (roomState.roomKey === roomName ? roomState.serverReadOnly : false)
  );

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    if (!roomName || !token || !userId) {
      return undefined;
    }

    let disposed = false;
    hasConnectedOnceRef.current = false;

    const ydoc = new Y.Doc();
    const ytext = ydoc.getText('monaco');
    ydocRef.current = ydoc;

    const wsUrl = getCollabWebSocketUrl(false);

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: roomName,
      document: ydoc,
      token: () => localStorage.getItem('token') || '',
      onStatus: ({ status }) => {
        if (disposed) return;
        setRoomState((prev) => {
          const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
          let nextStatus = status;
          if (status === 'connecting' && hasConnectedOnceRef.current) {
            nextStatus = 'reconnecting';
          } else if (status === 'connected') {
            hasConnectedOnceRef.current = true;
            nextStatus = 'connected';
          }
          return {
            ...base,
            roomKey: roomName,
            status: nextStatus,
          };
        });
      },
      onAuthenticated: ({ scope }) => {
        if (disposed) return;
        const serverReadOnly = scope === 'readonly';
        setRoomState((prev) => {
          const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
          return {
            ...base,
            roomKey: roomName,
            serverReadOnly,
            authError: null,
          };
        });
      },
      onAuthenticationFailed: ({ reason }) => {
        if (disposed) return;
        const msg = reason || 'Authentication failed';
        setRoomState((prev) => {
          const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
          return {
            ...base,
            roomKey: roomName,
            status: 'disconnected',
            isSynced: false,
            authError: msg,
          };
        });
        try {
          provider.disconnect();
        } catch {
          // ignore
        }
        callbacksRef.current.onAuthError?.(msg);
      },
      onSynced: ({ state }) => {
        if (disposed) return;
        setRoomState((prev) => {
          const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
          return {
            ...base,
            roomKey: roomName,
            isSynced: Boolean(state),
          };
        });
        if (state) {
          callbacksRef.current.onRemoteContentUpdate?.(fileId, ytext.toString(), {
            fromSync: true,
          });
        }
      },
      onUnsyncedChanges: ({ number }) => {
        if (disposed) return;
        setRoomState((prev) => {
          const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
          return {
            ...base,
            roomKey: roomName,
            hasUnsyncedChanges: number > 0,
          };
        });
      },
      onClose: ({ event }) => {
        if (disposed) return;
        if (event?.code === 4401 || event?.code === 4403 || event?.code === 4404) {
          try {
            provider.disconnect();
          } catch {
            // ignore
          }
          callbacksRef.current.onRoomClosed?.(event.code, event.reason || '');
        }
      },
    });

    providerRef.current = provider;

    // Publish initial sanitized local awareness state
    provider.setAwarenessField('user', {
      id: userId,
      name: displayName,
      color: userColor,
      status: 'viewing',
      readOnly: Boolean(localReadOnlyPref),
    });

    const handleAwarenessChange = () => {
      if (disposed || !provider.awareness) return;
      const list = extractCollaboratorsFromAwareness(provider.awareness, ydoc.clientID);
      syncAwarenessCursorStyles(list);
      setRoomState((prev) => {
        const base = prev.roomKey === roomName ? prev : { ...INITIAL_ROOM_STATE, roomKey: roomName };
        return {
          ...base,
          roomKey: roomName,
          collaborators: list,
        };
      });
    };

    provider.awareness?.on('change', handleAwarenessChange);
    handleAwarenessChange();

    const handleYTextObserve = (event, transaction) => {
      if (disposed) return;
      if (transaction?.local === false || transaction?.origin !== undefined) {
        callbacksRef.current.onRemoteContentUpdate?.(fileId, ytext.toString(), {
          fromLocal: Boolean(transaction?.local),
        });
      }
    };
    ytext.observe(handleYTextObserve);

    const mountTimer = setTimeout(() => {
      if (!disposed) {
        setCollabBindings({
          roomKey: roomName,
          ydoc,
          ytext,
          provider,
          awareness: provider.awareness,
        });
      }
    }, 0);

    return () => {
      disposed = true;
      clearTimeout(mountTimer);
      if (editingTimerRef.current) {
        clearTimeout(editingTimerRef.current);
        editingTimerRef.current = null;
      }
      ytext.unobserve(handleYTextObserve);
      provider.awareness?.off('change', handleAwarenessChange);
      try {
        provider.destroy();
      } catch {
        // ignore disposal errors
      }
      try {
        ydoc.destroy();
      } catch {
        // ignore disposal errors
      }
      if (providerRef.current === provider) providerRef.current = null;
      if (ydocRef.current === ydoc) ydocRef.current = null;
      syncAwarenessCursorStyles([]);
    };
    // Intentionally exclude localReadOnlyPref so toggling Read-Only mode does not recreate WebSocket
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomName, fileId, userId, displayName, userColor]);

  // Keep awareness readOnly flag synced when user toggles local read-only lock
  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || !roomName) return;
    const current = provider.awareness?.getLocalState()?.user || {};
    provider.setAwarenessField('user', {
      id: userId || current.id,
      name: displayName,
      color: userColor,
      status: effectiveReadOnly ? 'viewing' : current.status || 'viewing',
      readOnly: effectiveReadOnly,
    });
  }, [displayName, effectiveReadOnly, roomName, userColor, userId]);

  const markLocalEditing = useCallback(() => {
    const provider = providerRef.current;
    if (!provider || effectiveReadOnly) return;

    const current = provider.awareness?.getLocalState()?.user;
    if (current?.status !== 'editing') {
      provider.setAwarenessField('user', {
        id: userId,
        name: displayName,
        color: userColor,
        status: 'editing',
        readOnly: false,
      });
    }

    if (editingTimerRef.current) {
      clearTimeout(editingTimerRef.current);
    }
    editingTimerRef.current = setTimeout(() => {
      const p = providerRef.current;
      if (!p) return;
      p.setAwarenessField('user', {
        id: userId,
        name: displayName,
        color: userColor,
        status: 'viewing',
        readOnly: effectiveReadOnly,
      });
    }, EDITING_IDLE_TIMEOUT_MS);
  }, [displayName, effectiveReadOnly, userColor, userId]);

  const reconnect = useCallback(() => {
    const provider = providerRef.current;
    if (!provider) return;
    try {
      provider.configuration?.websocketProvider?.connect?.();
    } catch {
      // ignore
    }
  }, []);

  const currentRoomMatches = roomState.roomKey === roomName && Boolean(roomName);
  const activeBinding = collabBindings?.roomKey === roomName && Boolean(roomName) ? collabBindings : null;

  return {
    roomName,
    status: !roomName ? 'disconnected' : currentRoomMatches ? roomState.status : 'connecting',
    isSynced: currentRoomMatches ? roomState.isSynced : false,
    hasUnsyncedChanges: currentRoomMatches ? roomState.hasUnsyncedChanges : false,
    serverReadOnly: currentRoomMatches ? roomState.serverReadOnly : false,
    isReadOnly: effectiveReadOnly,
    toggleLocalReadOnly: () => setLocalReadOnlyPref((prev) => !prev),
    collaborators: currentRoomMatches ? roomState.collaborators : [],
    authError: currentRoomMatches ? roomState.authError : null,
    ydoc: activeBinding?.ydoc || null,
    yText: activeBinding?.ytext || null,
    awareness: activeBinding?.awareness || null,
    provider: activeBinding?.provider || null,
    markLocalEditing,
    reconnect,
  };
};

export default useCollaborativeDocument;
