import { useState, useEffect, useRef, useCallback, useMemo, useContext } from 'react';
import axios from '../../config/axios';
import Button from '../../components/Button';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import FileEditor from './FileEditor';
import { useToast } from '../../context/useToast';
import { UserContext } from '../../context/user.context';
import useCollaborativeDocument from '../../hooks/useCollaborativeDocument';
import getErrorMessage from '../../utils/getErrorMessage';
import { getFileIconInfo, getModelUriPath } from '../../utils/editorLanguage';
import { disposeMonacoModel } from '../../utils/monacoSetup';

const AUTOSAVE_DELAY_MS = 1000;
const EXPLORER_WIDTH_KEY = 'vf_explorer_width';
const MIN_EXPLORER_WIDTH = 180;
const MAX_EXPLORER_WIDTH = 380;

const getRecoveryKey = (projectId) => `vf_recovery_${projectId}`;
const getOpenTabsKey = (projectId) => `vf_open_tabs_${projectId}`;
const getActiveTabKey = (projectId) => `vf_active_file_${projectId}`;

const readJsonStorage = (key, fallback) => {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJsonStorage = (key, value) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
};

export const FilesPanel = ({
  projectId,
  projectName = 'Project Workspace',
}) => {
  const [files, setFiles] = useState([]);
  const [openTabIds, setOpenTabIds] = useState([]);
  const [mruTabIds, setMruTabIds] = useState([]);
  const [activeFileId, setActiveFileId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [explorerWidth, setExplorerWidth] = useState(() => {
    if (typeof window === 'undefined') return 240;
    const saved = Number(localStorage.getItem(EXPLORER_WIDTH_KEY));
    if (!Number.isNaN(saved) && saved >= MIN_EXPLORER_WIDTH && saved <= MAX_EXPLORER_WIDTH) {
      return saved;
    }
    return 240;
  });
  const [isResizingExplorer, setIsResizingExplorer] = useState(false);
  const explorerWidthRef = useRef(explorerWidth);
  useEffect(() => {
    explorerWidthRef.current = explorerWidth;
  }, [explorerWidth]);

  const handleStartExplorerResize = useCallback((e) => {
    e.preventDefault();
    setIsResizingExplorer(true);
    const startX = e.clientX;
    const startWidth = explorerWidthRef.current;

    const handleMouseMove = (moveEvent) => {
      const nextWidth = Math.max(
        MIN_EXPLORER_WIDTH,
        Math.min(MAX_EXPLORER_WIDTH, startWidth + (moveEvent.clientX - startX))
      );
      setExplorerWidth(nextWidth);
    };

    const handleMouseUp = () => {
      setIsResizingExplorer(false);
      try {
        localStorage.setItem(EXPLORER_WIDTH_KEY, String(explorerWidthRef.current));
      } catch {
        // Ignore storage errors
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  // New file modal state
  const [isNewFileModalOpen, setIsNewFileModalOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFilePath, setNewFilePath] = useState('');
  const [newFileError, setNewFileError] = useState('');
  const [isCreatingFile, setIsCreatingFile] = useState(false);

  // Rename state
  const [renamingFileId, setRenamingFileId] = useState(null);
  const [renamingFileName, setRenamingFileName] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  // Delete state
  const [deletingFile, setDeletingFile] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Unsaved close-tab confirmation state
  const [pendingCloseTabId, setPendingCloseTabId] = useState(null);
  const [isClosingWithSave, setIsClosingWithSave] = useState(false);

  // Per-file draft contents, save statuses, and recovered backups
  const [drafts, setDrafts] = useState({});
  const [saveStatuses, setSaveStatuses] = useState({}); // fileId -> 'saved' | 'saving' | 'unsaved' | 'error'
  const [recoveredFileIds, setRecoveredFileIds] = useState([]);

  // Refs for race-condition-free autosaving
  const autosaveTimersRef = useRef({});
  const lastSavedContentRef = useRef({});
  const latestContentRef = useRef({});
  const saveSeqRef = useRef({});
  const inFlightSaveRef = useRef({});
  const queuedSaveRef = useRef({});
  const deletedFileIdsRef = useRef(new Set());
  const saveFileRef = useRef(null);

  const toast = useToast();
  const { user, logout } = useContext(UserContext);
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const updateRecoveryEntry = useCallback(
    (fileId, content, filePath) => {
      if (!projectId || !fileId) return;
      const current = readJsonStorage(getRecoveryKey(projectId), {});
      if (content === null) {
        if (current[fileId]) {
          delete current[fileId];
          writeJsonStorage(getRecoveryKey(projectId), current);
        }
      } else {
        current[fileId] = {
          content,
          filePath: filePath || '',
          updatedAt: Date.now(),
        };
        writeJsonStorage(getRecoveryKey(projectId), current);
      }
    },
    [projectId]
  );

  // Persist open tabs and active file per project
  useEffect(() => {
    if (!projectId || loading) return;
    writeJsonStorage(getOpenTabsKey(projectId), openTabIds);
  }, [projectId, openTabIds, loading]);

  useEffect(() => {
    if (!projectId || loading) return;
    if (activeFileId) {
      writeJsonStorage(getActiveTabKey(projectId), activeFileId);
    } else if (typeof window !== 'undefined') {
      localStorage.removeItem(getActiveTabKey(projectId));
    }
  }, [projectId, activeFileId, loading]);

  // Clear timers on unmount
  useEffect(() => {
    const timers = autosaveTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  // Load project files and restore open tabs + local recovery drafts
  useEffect(() => {
    if (!projectId) return;

    let ignore = false;
    deletedFileIdsRef.current = new Set();

    axios
      .get(`/projects/${projectId}/files`)
      .then((res) => {
        if (ignore) return;
        const list = res.data?.files || [];
        const fileMap = new Map(list.map((f) => [f._id, f]));
        const recovery = readJsonStorage(getRecoveryKey(projectId), {});
        const recoveredIds = [];

        const initialDrafts = {};
        const initialStatuses = {};

        list.forEach((f) => {
          const serverContent = f.content || '';
          lastSavedContentRef.current[f._id] = serverContent;

          const recoveredEntry = recovery[f._id];
          if (
            recoveredEntry &&
            typeof recoveredEntry.content === 'string' &&
            recoveredEntry.content !== serverContent
          ) {
            initialDrafts[f._id] = recoveredEntry.content;
            latestContentRef.current[f._id] = recoveredEntry.content;
            initialStatuses[f._id] = 'unsaved';
            recoveredIds.push(f._id);
          } else {
            initialDrafts[f._id] = serverContent;
            latestContentRef.current[f._id] = serverContent;
            initialStatuses[f._id] = 'saved';
            if (recoveredEntry) {
              updateRecoveryEntry(f._id, null);
            }
          }
        });

        setFiles(list);
        setDrafts(initialDrafts);
        setSaveStatuses(initialStatuses);
        setRecoveredFileIds(recoveredIds);

        // Restore open tabs & active file
        const savedTabs = readJsonStorage(getOpenTabsKey(projectId), []);
        const validSavedTabs = Array.isArray(savedTabs)
          ? savedTabs.filter((id) => fileMap.has(id))
          : [];
        const initialTabs =
          validSavedTabs.length > 0
            ? validSavedTabs
            : list[0]?._id
            ? [list[0]._id]
            : [];

        const savedActive = readJsonStorage(getActiveTabKey(projectId), null);
        const initialActive =
          savedActive && fileMap.has(savedActive)
            ? savedActive
            : initialTabs[0] || null;

        if (initialActive && !initialTabs.includes(initialActive)) {
          initialTabs.unshift(initialActive);
        }

        setOpenTabIds(initialTabs);
        setMruTabIds(
          initialActive
            ? [initialActive, ...initialTabs.filter((id) => id !== initialActive)]
            : initialTabs
        );
        setActiveFileId(initialActive);

        if (recoveredIds.length > 0) {
          toastRef.current.info(
            `Recovered unsaved edits for ${recoveredIds.length} file${
              recoveredIds.length > 1 ? 's' : ''
            } from local backup.`
          );
        }
      })
      .catch((err) => {
        if (ignore) return;
        console.error('Fetch files error:', err);
        toastRef.current.error(getErrorMessage(err, 'Failed to load project files'));
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [projectId, updateRecoveryEntry]);

  const filesById = useMemo(() => {
    const map = new Map();
    files.forEach((f) => map.set(f._id, f));
    return map;
  }, [files]);

  const activeFile = useMemo(() => {
    return filesById.get(activeFileId) || null;
  }, [filesById, activeFileId]);

  const recoveredFileIdsRef = useRef(recoveredFileIds);
  useEffect(() => {
    recoveredFileIdsRef.current = recoveredFileIds;
  }, [recoveredFileIds]);

  const handleCollabContentUpdate = useCallback(
    (fileId, content, meta = {}) => {
      if (!fileId || typeof content !== 'string') return;
      if (meta.fromSync && recoveredFileIdsRef.current.includes(fileId)) {
        return;
      }

      latestContentRef.current[fileId] = content;
      setDrafts((prev) => (prev[fileId] === content ? prev : { ...prev, [fileId]: content }));

      if (meta.fromSync || meta.fromLocal === false) {
        lastSavedContentRef.current[fileId] = content;
        updateRecoveryEntry(fileId, null);
        setSaveStatuses((prev) =>
          prev[fileId] === 'saved' ? prev : { ...prev, [fileId]: 'saved' }
        );
      }
    },
    [updateRecoveryEntry]
  );

  const handleCollabAuthError = useCallback(
    (reason) => {
      const msg = String(reason || '');
      if (/session expired/i.test(msg)) {
        toastRef.current.error('Session expired. Please sign in again.');
        logout?.();
      } else if (msg) {
        toastRef.current.error(`Collaboration access denied: ${msg}`);
      }
    },
    [logout]
  );

  const handleCollabRoomClosed = useCallback((code, reason) => {
    if (code === 4401) {
      toastRef.current.error('Session expired. Please sign in again.');
      logout?.();
    } else if (code === 4403) {
      toastRef.current.error('Your access to this project was revoked.');
    } else if (code === 4404) {
      toastRef.current.info(reason || 'This file room was closed because the file was removed.');
    }
  }, [logout]);

  const isActiveRecovered = activeFileId ? recoveredFileIds.includes(activeFileId) : false;

  const collab = useCollaborativeDocument({
    projectId,
    fileId: activeFileId,
    user,
    enabled: !loading && Boolean(activeFileId) && !isActiveRecovered,
    onRemoteContentUpdate: handleCollabContentUpdate,
    onAuthError: handleCollabAuthError,
    onRoomClosed: handleCollabRoomClosed,
  });

  const collabConnectedRef = useRef(false);
  useEffect(() => {
    collabConnectedRef.current = Boolean(collab.status === 'connected' && collab.isSynced);
  }, [collab.status, collab.isSynced]);

  const openFiles = useMemo(() => {
    return openTabIds.map((id) => filesById.get(id)).filter(Boolean);
  }, [openTabIds, filesById]);

  // Open or focus a file tab
  const openFileTab = useCallback((fileId) => {
    if (!fileId) return;
    setOpenTabIds((prev) => (prev.includes(fileId) ? prev : [...prev, fileId]));
    setMruTabIds((prev) => [fileId, ...prev.filter((id) => id !== fileId)]);
    setActiveFileId(fileId);
  }, []);

  // Cycle open tabs in MRU / tab order (Ctrl+Tab / Ctrl+Shift+Tab)
  const cycleOpenTabs = useCallback(
    (direction = 1) => {
      if (openTabIds.length <= 1) return;
      const ordered = mruTabIds.filter((id) => openTabIds.includes(id));
      const list = ordered.length === openTabIds.length ? ordered : openTabIds;
      const currentIdx = list.indexOf(activeFileId);
      const nextIdx =
        currentIdx === -1
          ? 0
          : (currentIdx + direction + list.length) % list.length;
      const nextId = list[nextIdx];
      if (nextId) {
        setActiveFileId(nextId);
      }
    },
    [activeFileId, mruTabIds, openTabIds]
  );

  // Save file content to backend with sequence & concurrency protection
  const handleSaveFile = useCallback(
    async (fileId, explicitContent) => {
      if (!projectId || !fileId || deletedFileIdsRef.current.has(fileId)) {
        return { ok: false };
      }

      if (autosaveTimersRef.current[fileId]) {
        clearTimeout(autosaveTimersRef.current[fileId]);
        delete autosaveTimersRef.current[fileId];
      }

      const contentToSave =
        explicitContent !== undefined
          ? explicitContent
          : latestContentRef.current[fileId] ?? '';

      // Skip redundant network calls when content matches the last saved version
      if (
        contentToSave === lastSavedContentRef.current[fileId] &&
        !inFlightSaveRef.current[fileId]
      ) {
        updateRecoveryEntry(fileId, null);
        setRecoveredFileIds((prev) => prev.filter((id) => id !== fileId));
        setSaveStatuses((prev) =>
          prev[fileId] === 'saved' ? prev : { ...prev, [fileId]: 'saved' }
        );
        return { ok: true, skipped: true };
      }

      // Queue follow-up save instead of firing overlapping concurrent PUTs
      if (inFlightSaveRef.current[fileId]) {
        queuedSaveRef.current[fileId] = true;
        return { ok: true, queued: true };
      }

      inFlightSaveRef.current[fileId] = true;
      const seq = (saveSeqRef.current[fileId] || 0) + 1;
      saveSeqRef.current[fileId] = seq;

      setSaveStatuses((prev) => ({ ...prev, [fileId]: 'saving' }));

      try {
        const res = await axios.put(`/projects/${projectId}/files/${fileId}`, {
          content: contentToSave,
        });

        inFlightSaveRef.current[fileId] = false;
        if (deletedFileIdsRef.current.has(fileId)) {
          return { ok: false };
        }

        const updatedFile = res.data?.file;
        lastSavedContentRef.current[fileId] = contentToSave;

        // Update file metadata without clobbering newer unsaved drafts in the editor
        setFiles((prev) =>
          prev.map((f) =>
            f._id === fileId
              ? { ...f, ...updatedFile, content: contentToSave }
              : f
          )
        );

        const hasNewerEdits =
          latestContentRef.current[fileId] !== contentToSave;
        const wasQueued = Boolean(queuedSaveRef.current[fileId]);
        queuedSaveRef.current[fileId] = false;

        if (hasNewerEdits || wasQueued) {
          setSaveStatuses((prev) => ({ ...prev, [fileId]: 'unsaved' }));
          if (wasQueued && saveFileRef.current) {
            return saveFileRef.current(fileId, latestContentRef.current[fileId]);
          }
          // Ensure debounced save runs for the newer edits
          if (!autosaveTimersRef.current[fileId]) {
            autosaveTimersRef.current[fileId] = setTimeout(() => {
              saveFileRef.current?.(fileId);
            }, AUTOSAVE_DELAY_MS);
          }
          return { ok: true };
        }

        // Clean up local recovery backup once server matches latest content
        updateRecoveryEntry(fileId, null);
        setRecoveredFileIds((prev) => prev.filter((id) => id !== fileId));
        setSaveStatuses((prev) => ({ ...prev, [fileId]: 'saved' }));
        return { ok: true };
      } catch (err) {
        inFlightSaveRef.current[fileId] = false;
        if (deletedFileIdsRef.current.has(fileId)) {
          return { ok: false };
        }

        console.error('Save file error:', err);

        const hasNewerEdits =
          latestContentRef.current[fileId] !== contentToSave;
        const wasQueued = Boolean(queuedSaveRef.current[fileId]);
        queuedSaveRef.current[fileId] = false;

        if (wasQueued && saveFileRef.current) {
          return saveFileRef.current(fileId, latestContentRef.current[fileId]);
        }

        if (!hasNewerEdits || saveSeqRef.current[fileId] === seq) {
          setSaveStatuses((prev) => ({ ...prev, [fileId]: 'error' }));
        }

        const status = err.response?.status;
        if (status === 413) {
          toast.error('File size exceeds the 200 KB limit. Please reduce content size.');
        } else if (status === 409) {
          toast.error('A conflict occurred while saving this file.');
        } else {
          toast.error(getErrorMessage(err, 'Failed to save changes.'));
        }
        return { ok: false, error: err };
      }
    },
    [projectId, toast, updateRecoveryEntry]
  );

  useEffect(() => {
    saveFileRef.current = handleSaveFile;
  }, [handleSaveFile]);

  // Content change handler with debounced autosave (1000ms fallback) + immediate local recovery backup
  const handleChangeContent = useCallback(
    (fileId, newContent, meta = {}) => {
      if (!fileId) return;
      latestContentRef.current[fileId] = newContent;
      setDrafts((prev) => (prev[fileId] === newContent ? prev : { ...prev, [fileId]: newContent }));

      if (meta?.isRemoteSync) {
        return;
      }

      if (autosaveTimersRef.current[fileId]) {
        clearTimeout(autosaveTimersRef.current[fileId]);
        delete autosaveTimersRef.current[fileId];
      }

      if (newContent === lastSavedContentRef.current[fileId]) {
        updateRecoveryEntry(fileId, null);
        setRecoveredFileIds((prev) => prev.filter((id) => id !== fileId));
        setSaveStatuses((prev) => ({
          ...prev,
          [fileId]: inFlightSaveRef.current[fileId] ? 'saving' : 'saved',
        }));
        return;
      }

      const fileObj = filesById.get(fileId);
      updateRecoveryEntry(fileId, newContent, fileObj?.path || fileObj?.name);

      // When live Yjs + Hocuspocus collaboration is active on the current file,
      // Hocuspocus handles CRDT diff sync and server-side debounced persistence.
      if (collabConnectedRef.current && fileId === activeFileId) {
        setSaveStatuses((prev) =>
          prev[fileId] === 'saved' ? prev : { ...prev, [fileId]: 'saved' }
        );
        return;
      }

      setSaveStatuses((prev) => ({ ...prev, [fileId]: 'unsaved' }));

      autosaveTimersRef.current[fileId] = setTimeout(() => {
        handleSaveFile(fileId);
      }, AUTOSAVE_DELAY_MS);
    },
    [activeFileId, filesById, handleSaveFile, updateRecoveryEntry]
  );

  // Discard unsaved/recovered changes for a file and revert to server content
  const handleDiscardChanges = useCallback(
    (fileId) => {
      if (!fileId) return;
      if (autosaveTimersRef.current[fileId]) {
        clearTimeout(autosaveTimersRef.current[fileId]);
        delete autosaveTimersRef.current[fileId];
      }
      const savedContent = lastSavedContentRef.current[fileId] ?? '';
      latestContentRef.current[fileId] = savedContent;
      setDrafts((prev) => ({ ...prev, [fileId]: savedContent }));
      setSaveStatuses((prev) => ({ ...prev, [fileId]: 'saved' }));
      updateRecoveryEntry(fileId, null);
      setRecoveredFileIds((prev) => prev.filter((id) => id !== fileId));
    },
    [updateRecoveryEntry]
  );

  // Automatically retry failed saves when browser regains connectivity
  useEffect(() => {
    const handleOnline = () => {
      Object.entries(saveStatuses).forEach(([fileId, status]) => {
        if (status === 'error') {
          handleSaveFile(fileId);
        }
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [handleSaveFile, saveStatuses]);

  // Warn user before leaving browser tab if any file has unsaved/failed changes
  useEffect(() => {
    const hasPendingWork = Object.values(saveStatuses).some(
      (s) => s === 'unsaved' || s === 'saving' || s === 'error'
    );
    const handleBeforeUnload = (e) => {
      if (hasPendingWork) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveStatuses]);

  // Close tab helpers
  const forceCloseTab = useCallback(
    (fileId) => {
      if (autosaveTimersRef.current[fileId]) {
        clearTimeout(autosaveTimersRef.current[fileId]);
        delete autosaveTimersRef.current[fileId];
      }

      setOpenTabIds((prev) => {
        const nextTabs = prev.filter((id) => id !== fileId);
        if (activeFileId === fileId) {
          const nextMru = mruTabIds.find(
            (id) => id !== fileId && nextTabs.includes(id)
          );
          setActiveFileId(nextMru || nextTabs[0] || null);
        }
        return nextTabs;
      });
      setMruTabIds((prev) => prev.filter((id) => id !== fileId));
    },
    [activeFileId, mruTabIds]
  );

  const requestCloseTab = useCallback(
    (fileId) => {
      if (!fileId) return;
      const status = saveStatuses[fileId] || 'saved';
      if (status === 'unsaved' || status === 'error' || status === 'saving') {
        setPendingCloseTabId(fileId);
        return;
      }
      forceCloseTab(fileId);
    },
    [forceCloseTab, saveStatuses]
  );

  const handleSaveAndCloseTab = async () => {
    if (!pendingCloseTabId) return;
    setIsClosingWithSave(true);
    const res = await handleSaveFile(pendingCloseTabId);
    setIsClosingWithSave(false);
    if (res?.ok) {
      const targetId = pendingCloseTabId;
      setPendingCloseTabId(null);
      forceCloseTab(targetId);
    }
  };

  const handleDiscardAndCloseTab = () => {
    if (!pendingCloseTabId) return;
    const targetId = pendingCloseTabId;
    handleDiscardChanges(targetId);
    setPendingCloseTabId(null);
    forceCloseTab(targetId);
  };

  // New File validation
  const validateFileNameAndPath = (name, path) => {
    const cleanName = name.trim();
    const cleanPath = (path || cleanName).trim();

    if (!cleanName) return 'File name is required';
    if (cleanName.length > 100) return 'File name cannot exceed 100 characters';
    if (cleanPath.length > 200) return 'Path cannot exceed 200 characters';
    if (cleanPath.includes('..')) return "Path cannot contain '..'";
    if (cleanPath.startsWith('/')) return 'Path cannot start with a leading slash';
    if (cleanPath.includes('\\')) return 'Path cannot contain backslashes';
    return null;
  };

  const handleCreateFile = async (e) => {
    e.preventDefault();
    const validationError = validateFileNameAndPath(newFileName, newFilePath);
    if (validationError) {
      setNewFileError(validationError);
      return;
    }

    try {
      setIsCreatingFile(true);
      setNewFileError('');

      const cleanName = newFileName.trim();
      const cleanPath = (newFilePath || cleanName).trim();

      const res = await axios.post(`/projects/${projectId}/files`, {
        name: cleanName,
        path: cleanPath,
        content: '',
      });

      const newFile = res.data?.file;
      lastSavedContentRef.current[newFile._id] = '';
      latestContentRef.current[newFile._id] = '';

      setFiles((prev) => [...prev, newFile]);
      setDrafts((prev) => ({ ...prev, [newFile._id]: '' }));
      setSaveStatuses((prev) => ({ ...prev, [newFile._id]: 'saved' }));
      setOpenTabIds((prev) => [...prev, newFile._id]);
      setMruTabIds((prev) => [newFile._id, ...prev.filter((id) => id !== newFile._id)]);
      setActiveFileId(newFile._id);

      toast.success(`File "${cleanName}" created`);
      setNewFileName('');
      setNewFilePath('');
      setIsNewFileModalOpen(false);
    } catch (err) {
      const status = err.response?.status;
      if (status === 409) {
        setNewFileError('A file with this path already exists');
      } else if (status === 413) {
        setNewFileError('Content is too large (max 200 KB)');
      } else {
        setNewFileError(getErrorMessage(err, 'Failed to create file'));
      }
    } finally {
      setIsCreatingFile(false);
    }
  };

  const handleStartRename = (file, e) => {
    e.stopPropagation();
    setRenamingFileId(file._id);
    setRenamingFileName(file.name);
  };

  const handleConfirmRename = async (fileId) => {
    const trimmed = renamingFileName.trim();
    if (!trimmed || isRenaming) {
      if (!trimmed) setRenamingFileId(null);
      return;
    }

    const existingFile = filesById.get(fileId);
    if (existingFile && existingFile.name === trimmed) {
      setRenamingFileId(null);
      return;
    }

    if (trimmed.length > 100) {
      toast.error('File name cannot exceed 100 characters');
      return;
    }

    try {
      setIsRenaming(true);
      const oldUri = existingFile ? getModelUriPath(existingFile) : null;

      const res = await axios.put(`/projects/${projectId}/files/${fileId}`, {
        name: trimmed,
      });

      const updated = res.data?.file;
      if (oldUri && updated) {
        const newUri = getModelUriPath(updated);
        if (oldUri !== newUri) {
          disposeMonacoModel(oldUri);
        }
      }

      setFiles((prev) =>
        prev.map((f) => (f._id === fileId ? { ...f, ...updated } : f))
      );
      toast.success('File renamed successfully');
      setRenamingFileId(null);
    } catch (err) {
      const status = err.response?.status;
      if (status === 409) {
        toast.error('A file with this name already exists in this folder');
      } else {
        toast.error(getErrorMessage(err, 'Failed to rename file'));
      }
    } finally {
      setIsRenaming(false);
    }
  };

  const handleDeleteFile = async () => {
    if (!deletingFile) return;
    const targetId = deletingFile._id;
    const targetUri = getModelUriPath(deletingFile);

    try {
      setIsDeleting(true);
      await axios.delete(`/projects/${projectId}/files/${targetId}`);
      deletedFileIdsRef.current.add(targetId);

      if (autosaveTimersRef.current[targetId]) {
        clearTimeout(autosaveTimersRef.current[targetId]);
        delete autosaveTimersRef.current[targetId];
      }

      updateRecoveryEntry(targetId, null);
      disposeMonacoModel(targetUri);

      toast.success(`Deleted file "${deletingFile.name}"`);

      setFiles((prev) => prev.filter((f) => f._id !== targetId));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setSaveStatuses((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setRecoveredFileIds((prev) => prev.filter((id) => id !== targetId));
      forceCloseTab(targetId);
      setDeletingFile(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete file'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Sync Explorer, Open Tabs, Drafts, and Monaco models after Multi-File AI operations succeed
  const handleAppliedMultiFileEdits = useCallback(
    ({ appliedFiles = [], deletedFileIds = [] } = {}) => {
      const deletedSet = new Set((deletedFileIds || []).map(String));

      deletedSet.forEach((fid) => {
        deletedFileIdsRef.current.add(fid);
        const existing = filesById.get(fid);
        if (existing) {
          disposeMonacoModel(getModelUriPath(existing));
        }
        updateRecoveryEntry(fid, null);
        if (autosaveTimersRef.current[fid]) {
          clearTimeout(autosaveTimersRef.current[fid]);
          delete autosaveTimersRef.current[fid];
        }
      });

      setFiles((prev) => {
        let next = prev.filter((f) => !deletedSet.has(String(f._id)));
        for (const af of appliedFiles) {
          const idx = next.findIndex((f) => String(f._id) === String(af._id));
          if (idx >= 0) {
            const oldUri = getModelUriPath(next[idx]);
            const newUri = getModelUriPath(af);
            if (oldUri !== newUri) disposeMonacoModel(oldUri);
            next[idx] = { ...next[idx], ...af };
          } else {
            next.push(af);
          }
        }
        return next.sort((a, b) => (a.path || a.name).localeCompare(b.path || b.name));
      });

      setDrafts((prev) => {
        const next = { ...prev };
        deletedSet.forEach((fid) => delete next[fid]);
        for (const af of appliedFiles) {
          const content = af.content ?? '';
          next[af._id] = content;
          lastSavedContentRef.current[af._id] = content;
          latestContentRef.current[af._id] = content;
          updateRecoveryEntry(af._id, null);
        }
        return next;
      });

      setSaveStatuses((prev) => {
        const next = { ...prev };
        deletedSet.forEach((fid) => delete next[fid]);
        for (const af of appliedFiles) {
          next[af._id] = 'saved';
        }
        return next;
      });

      if (deletedSet.size > 0) {
        deletedSet.forEach((fid) => forceCloseTab(fid));
      }

      if (appliedFiles.length > 0 && !activeFileId) {
        openFileTab(appliedFiles[0]._id);
      }
    },
    [activeFileId, filesById, forceCloseTab, openFileTab, updateRecoveryEntry]
  );

  const pendingCloseFile = pendingCloseTabId ? filesById.get(pendingCloseTabId) : null;

  const effectiveActiveSaveStatus = useMemo(() => {
    if (!activeFile) return 'saved';
    const localStatus = saveStatuses[activeFile._id] || 'saved';
    if (localStatus === 'error' || localStatus === 'saving') {
      return localStatus;
    }
    if (collab.status === 'connected' && collab.isSynced) {
      return collab.hasUnsyncedChanges ? 'saving' : 'saved';
    }
    return localStatus;
  }, [activeFile, collab.hasUnsyncedChanges, collab.isSynced, collab.status, saveStatuses]);

  return (
    <div
      className={`flex h-full w-full overflow-hidden bg-bg/95 ${
        isResizingExplorer ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Left Sidebar: Resizable File Explorer */}
      {!isSidebarCollapsed && (
        <>
          <aside
            style={{ width: `${explorerWidth}px` }}
            className="flex shrink-0 bg-surface/80 flex-col overflow-hidden"
          >
        {/* Files Header & Add Button */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] px-3.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted font-medium flex items-center gap-1.5">
            <i className="ri-folder-open-line text-xs text-primary" />
            Explorer ({files.length})
          </span>
          <button
            type="button"
            onClick={() => {
              setNewFileError('');
              setNewFileName('');
              setNewFilePath('');
              setIsNewFileModalOpen(true);
            }}
            className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-text-muted hover:text-white hover:border-primary/40 transition-all focus-ring"
            title="Create new file"
            aria-label="Create new file"
          >
            <i className="ri-file-add-line text-xs" />
          </button>
        </div>

        {/* Files List */}
        <div className="flex-1 overflow-y-auto py-1.5">
          {loading ? (
            <div className="space-y-1.5 p-2.5">
              <div className="h-7 w-full rounded-lg bg-white/[0.04] skeleton-shimmer" />
              <div className="h-7 w-full rounded-lg bg-white/[0.04] skeleton-shimmer" />
              <div className="h-7 w-full rounded-lg bg-white/[0.04] skeleton-shimmer" />
            </div>
          ) : files.length > 0 ? (
            <ul className="space-y-0.5 px-2" role="list">
              {files.map((file) => {
                const isActive = file._id === activeFileId;
                const isItemRenaming = file._id === renamingFileId;
                const status = saveStatuses[file._id];
                const { icon, colorClass } = getFileIconInfo(file.name || file.path);

                return (
                  <li
                    key={file._id}
                    onClick={() => openFileTab(file._id)}
                    className={`group relative flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-mono transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-white/[0.08] text-white font-medium border border-primary/30'
                        : 'text-text-muted hover:bg-white/[0.04] hover:text-white border border-transparent'
                    }`}
                  >
                    {/* Active Bar indicator */}
                    {isActive && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-gradient-to-b from-primary to-accent"
                        aria-hidden="true"
                      />
                    )}

                    <div className="flex items-center gap-2 min-w-0 flex-1 pl-1">
                      <i className={`text-sm shrink-0 ${icon} ${colorClass}`} />

                      {isItemRenaming ? (
                        <input
                          type="text"
                          value={renamingFileName}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenamingFileName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleConfirmRename(file._id);
                            if (e.key === 'Escape') setRenamingFileId(null);
                          }}
                          onBlur={() => handleConfirmRename(file._id)}
                          className="w-full tile-input border-primary/50 px-1.5 py-0.5 text-xs text-white rounded-md outline-none"
                        />
                      ) : (
                        <span className="truncate" title={file.path || file.name}>
                          {file.path || file.name}
                        </span>
                      )}
                    </div>

                    {/* Action icons on hover */}
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {!isItemRenaming && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleStartRename(file, e)}
                            className="p-1 text-text-faint hover:text-white rounded focus-ring"
                            title="Rename file"
                            aria-label={`Rename ${file.name}`}
                          >
                            <i className="ri-edit-line text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingFile(file);
                            }}
                            className="p-1 text-text-faint hover:text-red-400 rounded focus-ring"
                            title="Delete file"
                            aria-label={`Delete ${file.name}`}
                          >
                            <i className="ri-delete-bin-line text-xs" />
                          </button>
                        </>
                      )}
                    </div>

                    {/* Unsaved / Error indicator dot when not hovering */}
                    {(status === 'unsaved' || status === 'error') && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full group-hover:hidden shrink-0 ${
                          status === 'error' ? 'bg-red-400' : 'bg-primary'
                        }`}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-4 text-center text-xs text-text-faint">
              <p className="mb-2">No files yet</p>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  setNewFileError('');
                  setNewFileName('');
                  setNewFilePath('');
                  setIsNewFileModalOpen(true);
                }}
              >
                Create file
              </Button>
            </div>
          )}
        </div>
      </aside>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize file explorer"
            onMouseDown={handleStartExplorerResize}
            className="w-1 shrink-0 cursor-col-resize bg-white/[0.06] hover:bg-primary/60 active:bg-primary transition-colors"
            title="Drag to resize file explorer"
          />
        </>
      )}

      {/* Main Workspace Area: Multi-Tab Monaco IDE */}
      <main className="flex flex-1 flex-col h-full min-w-0 overflow-hidden">
        <FileEditor
          projectName={projectName}
          projectId={projectId}
          files={files}
          drafts={drafts}
          openFiles={openFiles}
          activeFile={activeFile}
          draftContent={
            activeFile
              ? drafts[activeFile._id] ?? activeFile.content ?? ''
              : ''
          }
          saveStatus={effectiveActiveSaveStatus}
          saveStatuses={saveStatuses}
          isRecovered={isActiveRecovered}
          isSidebarCollapsed={isSidebarCollapsed}
          collabStatus={collab.status}
          isCollabSynced={collab.isSynced}
          collaborators={collab.collaborators}
          isReadOnly={collab.isReadOnly}
          serverReadOnly={collab.serverReadOnly}
          yText={collab.yText}
          awareness={collab.awareness}
          onToggleReadOnly={collab.toggleLocalReadOnly}
          onReconnectCollab={collab.reconnect}
          onLocalTyping={collab.markLocalEditing}
          onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
          onSelectTab={openFileTab}
          onCloseTab={requestCloseTab}
          onCycleTabs={cycleOpenTabs}
          onNewFile={() => {
            setNewFileError('');
            setNewFileName('');
            setNewFilePath('');
            setIsNewFileModalOpen(true);
          }}
          onChangeContent={handleChangeContent}
          onSaveContent={handleSaveFile}
          onRetrySave={() => activeFile && handleSaveFile(activeFile._id)}
          onDiscardRecovery={() =>
            activeFile && handleDiscardChanges(activeFile._id)
          }
          onAppliedMultiFileEdits={handleAppliedMultiFileEdits}
        />
      </main>

      {/* New File Modal */}
      <Modal
        isOpen={isNewFileModalOpen}
        onClose={() => setIsNewFileModalOpen(false)}
        title="Create New File"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateFile} className="space-y-4">
          {newFileError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
              {newFileError}
            </div>
          )}

          <div>
            <label
              className="block text-xs font-medium text-text-muted mb-1.5"
              htmlFor="new-file-name"
            >
              File Name
            </label>
            <input
              id="new-file-name"
              type="text"
              value={newFileName}
              onChange={(e) => {
                setNewFileName(e.target.value);
                setNewFileError('');
              }}
              placeholder="e.g. server.js or utils/helper.js"
              className="w-full rounded-xl tile-input px-3.5 py-2.5 text-xs text-white placeholder:text-text-muted transition-all font-mono"
              autoFocus
              required
            />
          </div>

          <div>
            <label
              className="block text-xs font-medium text-text-muted mb-1.5"
              htmlFor="new-file-path"
            >
              Path (Optional folder override)
            </label>
            <input
              id="new-file-path"
              type="text"
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
              placeholder="Defaults to file name (no leading slash)"
              className="w-full rounded-xl tile-input px-3.5 py-2.5 text-xs text-white placeholder:text-text-muted transition-all font-mono"
            />
            <p className="mt-1 text-[11px] text-text-faint">
              No &apos;..&apos;, no leading slashes, max 200 characters.
            </p>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsNewFileModalOpen(false)}
              disabled={isCreatingFile}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={isCreatingFile}
            >
              Create File
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete File Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingFile)}
        onClose={() => setDeletingFile(null)}
        onConfirm={handleDeleteFile}
        title="Delete File"
        message={`Are you sure you want to permanently delete "${deletingFile?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        confirmVariant="danger"
        loading={isDeleting}
      />

      {/* Unsaved Changes Tab Close Confirmation */}
      <Modal
        isOpen={Boolean(pendingCloseTabId)}
        onClose={() => !isClosingWithSave && setPendingCloseTabId(null)}
        title="Unsaved Changes"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary leading-relaxed">
            Do you want to save your changes to{' '}
            <span className="font-mono text-white">
              {pendingCloseFile?.path || pendingCloseFile?.name || 'this file'}
            </span>{' '}
            before closing?
          </p>
          <p className="text-xs text-text-muted">
            Your changes will be lost if you close without saving.
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPendingCloseTabId(null)}
              disabled={isClosingWithSave}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleDiscardAndCloseTab}
              disabled={isClosingWithSave}
            >
              Discard Changes
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveAndCloseTab}
              loading={isClosingWithSave}
            >
              Save &amp; Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default FilesPanel;
