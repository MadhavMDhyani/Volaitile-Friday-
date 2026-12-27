import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useMemo,
  useState,
  useCallback,
} from 'react';
import Button from '../../components/Button';
import { useToast } from '../../context/useToast';
import AiCodeAssistant from './AiCodeAssistant';
import EditorTabs from './editor/EditorTabs';
import EditorToolbar from './editor/EditorToolbar';
import EditorStatusBar from './editor/EditorStatusBar';
import BottomWorkspacePanel from './editor/BottomWorkspacePanel';
import CommandPaletteModal from './editor/CommandPaletteModal';
import {
  detectMonacoLanguage,
  getModelUriPath,
} from '../../utils/editorLanguage';
import { formatShortcut } from '../../utils/platform';

const MonacoCodePane = lazy(() => import('./editor/MonacoCodePane'));
const DiffPreviewModal = lazy(() => import('./editor/DiffPreviewModal'));

const SETTINGS_STORAGE_KEY = 'vf_editor_settings';

const getInitialSettings = () => {
  const defaults = {
    fontSize: 13,
    tabSize: 2,
    insertSpaces: true,
    wordWrap: false,
    minimap: true,
    lineNumbers: true,
    renderWhitespace: false,
    formatOnType: true,
    inlineErrors: true,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
};

export const FileEditor = ({
  projectName = 'Project Workspace',
  projectId,
  files = [],
  drafts = {},
  openFiles = [],
  activeFile,
  draftContent = '',
  saveStatus = 'saved',
  saveStatuses = {},
  isRecovered = false,
  isSidebarCollapsed = false,
  collabStatus = 'disconnected',
  isCollabSynced = false,
  collaborators = [],
  isReadOnly = false,
  serverReadOnly = false,
  yText = null,
  awareness = null,
  onToggleReadOnly,
  onReconnectCollab,
  onLocalTyping,
  onToggleSidebar,
  onSelectTab,
  onCloseTab,
  onCycleTabs,
  onNewFile,
  onChangeContent,
  onSaveContent,
  onRetrySave,
  onDiscardRecovery,
  onAppliedMultiFileEdits,
}) => {
  const toast = useToast();
  const editorApiRef = useRef(null);
  const pendingJumpRef = useRef(null);
  const activeFileIdRef = useRef(activeFile?._id);

  useEffect(() => {
    activeFileIdRef.current = activeFile?._id;
  }, [activeFile?._id]);

  const [settings, setSettings] = useState(getInitialSettings);
  const [copied, setCopied] = useState(false);
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [diffPreviewCode, setDiffPreviewCode] = useState(null);
  const [multiDiffModal, setMultiDiffModal] = useState(null);

  // Optional Bottom Problems & Workspace Console Drawer
  const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(false);
  const [bottomPanelTab, setBottomPanelTab] = useState('problems');
  const [workspaceLogs, setWorkspaceLogs] = useState([]);

  const [cursorState, setCursorState] = useState({
    lineNumber: 1,
    column: 1,
    selectionLength: 0,
    selectedText: '',
    selectedLineCount: 0,
    hasSelection: false,
  });
  const [markers, setMarkers] = useState({ errors: 0, warnings: 0, items: [] });
  const [aiActionRequest, setAiActionRequest] = useState(null);

  const appendLog = useCallback((source, message, level = 'info') => {
    const now = new Date();
    const time = now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setWorkspaceLogs((prev) => [
      {
        id: `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
        time,
        source,
        message,
        level,
      },
      ...prev.slice(0, 49),
    ]);
  }, []);

  // Log save-status transitions into workspace log
  const prevSaveStatusRef = useRef(saveStatus);
  useEffect(() => {
    const prev = prevSaveStatusRef.current;
    if (prev !== saveStatus && activeFile) {
      if (saveStatus === 'saved' && prev === 'saving') {
        const timer = setTimeout(() => {
          appendLog('Sync', `Saved ${activeFile.path || activeFile.name}`, 'success');
        }, 0);
        prevSaveStatusRef.current = saveStatus;
        return () => clearTimeout(timer);
      }
      if (saveStatus === 'error') {
        const timer = setTimeout(() => {
          appendLog('Sync', `Failed to save ${activeFile.path || activeFile.name}`, 'error');
        }, 0);
        prevSaveStatusRef.current = saveStatus;
        return () => clearTimeout(timer);
      }
    }
    prevSaveStatusRef.current = saveStatus;
  }, [activeFile, appendLog, saveStatus]);

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const language = useMemo(() => {
    if (!activeFile) return 'plaintext';
    return detectMonacoLanguage(
      activeFile.path || activeFile.name,
      activeFile.language
    );
  }, [activeFile]);

  const modelUriPath = useMemo(() => {
    return activeFile ? getModelUriPath(activeFile) : '';
  }, [activeFile]);

  const handleEditorApiReady = useCallback((api) => {
    editorApiRef.current = api;
    if (api && pendingJumpRef.current) {
      const target = pendingJumpRef.current;
      if (!target.fileId || target.fileId === activeFileIdRef.current) {
        pendingJumpRef.current = null;
        setTimeout(() => api.revealPosition(target.lineNumber || 1, 1), 60);
      }
    }
  }, []);

  const liveContentByPath = useMemo(() => {
    const map = {};
    for (const f of files) {
      const pathKey = (f.path || f.name || '').replace(/\\/g, '/');
      if (pathKey) {
        map[pathKey] = drafts[f._id] ?? f.content ?? '';
      }
    }
    return map;
  }, [drafts, files]);

  const handleJumpToFileLine = useCallback(
    (filePath, lineNumber = 1) => {
      const cleanPath = String(filePath || '').replace(/\\/g, '/').trim();
      const target = files.find(
        (f) => (f.path || f.name) === cleanPath || f.name === cleanPath
      );
      if (!target) {
        toast.info(`File "${cleanPath}" is not in the active explorer list.`);
        return;
      }

      if (activeFile?._id === target._id) {
        editorApiRef.current?.revealPosition(lineNumber, 1);
      } else {
        pendingJumpRef.current = { fileId: target._id, lineNumber };
        onSelectTab?.(target._id);
      }
    },
    [activeFile?._id, files, onSelectTab, toast]
  );

  useEffect(() => {
    if (pendingJumpRef.current && activeFile?._id === pendingJumpRef.current.fileId) {
      const { lineNumber } = pendingJumpRef.current;
      pendingJumpRef.current = null;
      setTimeout(() => editorApiRef.current?.revealPosition(lineNumber || 1, 1), 80);
    }
  }, [activeFile?._id]);

  const handleSaveShortcut = useCallback(() => {
    if (isReadOnly) {
      toast.info('Read-Only mode is enabled');
      return;
    }
    if (activeFile?._id) {
      onSaveContent?.(activeFile._id);
    }
  }, [activeFile, isReadOnly, onSaveContent, toast]);

  const handleCopyContent = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(draftContent || '');
      setCopied(true);
      toast.info('File content copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy content to clipboard');
    }
  }, [draftContent, toast]);

  const handleFormatResult = useCallback(
    (res) => {
      if (res?.ok) {
        toast.success('Document formatted');
        appendLog('Editor', `Formatted ${activeFile?.name || 'document'}`, 'success');
      } else {
        const msg = res?.reason || 'Unable to format document';
        toast.error(msg);
        appendLog('Editor', `Format skipped (${activeFile?.name || 'document'}): ${msg}`, 'error');
      }
    },
    [activeFile?.name, appendLog, toast]
  );

  const handleFormatDocument = useCallback(async () => {
    const api = editorApiRef.current;
    if (!api) return;
    const res = await api.formatDocument();
    handleFormatResult(res);
  }, [handleFormatResult]);

  const handleAskFridayAction = useCallback(
    (mode, selectedCode, meta = null) => {
      const code = selectedCode ?? editorApiRef.current?.getSelectedText?.() ?? '';
      setIsAiAssistantOpen(true);
      setAiActionRequest({
        id: Date.now(),
        mode,
        code,
        ...(meta || {}),
      });
      appendLog('Friday AI', `Triggered ${mode} for ${activeFile?.name || 'file'}`, 'info');
    },
    [activeFile?.name, appendLog]
  );

  const handleInsertCode = useCallback(
    (code) => {
      if (!activeFile?._id) return;
      if (isReadOnly) {
        toast.info('Disable Read-Only mode to insert AI code');
        return;
      }
      const inserted = editorApiRef.current?.insertAtCursor(code);
      if (!inserted) {
        const updated = (draftContent ? `${draftContent}\n\n` : '') + code;
        onChangeContent?.(activeFile._id, updated);
      }
      appendLog('Friday AI', `Inserted generated code into ${activeFile.name}`, 'success');
    },
    [activeFile, appendLog, draftContent, isReadOnly, onChangeContent, toast]
  );

  const handleReplaceSelection = useCallback(
    (code) => {
      if (!activeFile?._id) return false;
      if (isReadOnly) {
        toast.info('Disable Read-Only mode to replace code');
        return false;
      }
      const replaced = editorApiRef.current?.replaceSelection(code);
      if (!replaced) {
        toast.info('Select code in the editor first, or use Insert at Cursor.');
        return false;
      }
      appendLog('Friday AI', `Replaced selection in ${activeFile.name}`, 'success');
      return true;
    },
    [activeFile, appendLog, isReadOnly, toast]
  );

  const handleConfirmFullReplace = useCallback(
    (newCode) => {
      if (!activeFile?._id) return;
      if (isReadOnly) {
        toast.info('Disable Read-Only mode to apply file changes');
        return;
      }
      if (yText && isCollabSynced && yText.doc) {
        yText.doc.transact(() => {
          yText.delete(0, yText.length);
          yText.insert(0, newCode);
        }, 'friday-ai');
      } else {
        onChangeContent?.(activeFile._id, newCode);
      }
      toast.success('Applied full-file replacement');
      appendLog('Friday AI', `Replaced full contents of ${activeFile.name}`, 'success');
    },
    [activeFile, appendLog, isCollabSynced, isReadOnly, onChangeContent, toast, yText]
  );

  const handleToggleIndentation = useCallback(() => {
    if (settings.insertSpaces && settings.tabSize === 2) {
      updateSettings({ insertSpaces: true, tabSize: 4 });
    } else if (settings.insertSpaces && settings.tabSize === 4) {
      updateSettings({ insertSpaces: false, tabSize: 4 });
    } else {
      updateSettings({ insertSpaces: true, tabSize: 2 });
    }
  }, [settings.insertSpaces, settings.tabSize, updateSettings]);

  // Cross-platform keyboard shortcuts (Windows/Linux Ctrl + macOS Cmd, plus e.code for Option combos)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const code = e.code;
      const inMonaco = Boolean(e.target?.closest?.('.monaco-editor'));
      const inOtherInput =
        !inMonaco &&
        (e.target?.tagName === 'INPUT' ||
          e.target?.tagName === 'TEXTAREA' ||
          e.target?.tagName === 'SELECT' ||
          e.target?.isContentEditable);

      // Ctrl/Cmd + S: Save active file
      if (mod && !e.shiftKey && !e.altKey && (key === 's' || code === 'KeyS')) {
        e.preventDefault();
        handleSaveShortcut();
        return;
      }

      // Ctrl/Cmd + Shift + P: IDE Command Palette
      if (mod && e.shiftKey && (key === 'p' || code === 'KeyP')) {
        e.preventDefault();
        e.stopPropagation();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      // Ctrl/Cmd + I: Toggle Friday AI Assistant
      if (mod && !e.shiftKey && !e.altKey && (key === 'i' || code === 'KeyI')) {
        e.preventDefault();
        setIsAiAssistantOpen((prev) => !prev);
        return;
      }

      // Ctrl/Cmd + B: Toggle Explorer Sidebar
      if (mod && !e.shiftKey && !e.altKey && (key === 'b' || code === 'KeyB')) {
        e.preventDefault();
        onToggleSidebar?.();
        return;
      }

      // Ctrl/Cmd + `: Toggle Bottom Console / Problems Panel
      if (mod && !e.shiftKey && !e.altKey && (e.key === '`' || code === 'Backquote')) {
        e.preventDefault();
        setIsBottomPanelOpen((prev) => !prev);
        return;
      }

      // Ctrl + Tab / Ctrl + Shift + Tab: Switch open files
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault();
        onCycleTabs?.(e.shiftKey ? -1 : 1);
        return;
      }

      // Alt/Option + ] / [: Cross-platform browser-safe tab cycling
      if (e.altKey && !mod && (code === 'BracketRight' || code === 'BracketLeft')) {
        e.preventDefault();
        onCycleTabs?.(code === 'BracketRight' ? 1 : -1);
        return;
      }

      // Ctrl/Cmd + W (or Alt/Option + W fallback): Close active tab with unsaved protection
      if (
        ((mod && !e.shiftKey && !e.altKey && (key === 'w' || code === 'KeyW')) ||
          (e.altKey && !mod && (key === 'w' || code === 'KeyW'))) &&
        activeFile?._id
      ) {
        e.preventDefault();
        onCloseTab?.(activeFile._id);
        return;
      }

      // Alt/Option + Shift + F: Format document (uses e.code for macOS Option compatibility)
      if (e.altKey && e.shiftKey && !mod && (key === 'f' || code === 'KeyF') && activeFile) {
        e.preventDefault();
        handleFormatDocument();
        return;
      }

      // Escape: Exit fullscreen (if no palette or diff modal is open)
      if (
        e.key === 'Escape' &&
        isFullscreen &&
        !isCommandPaletteOpen &&
        diffPreviewCode === null &&
        !inMonaco
      ) {
        setIsFullscreen(false);
        return;
      }

      if (inOtherInput || inMonaco) return;

      // Fallback shortcuts when focus is outside Monaco
      if (mod && e.altKey && !e.shiftKey && (key === 'l' || code === 'KeyL') && activeFile) {
        e.preventDefault();
        handleFormatDocument();
      } else if (mod && !e.shiftKey && (key === 'f' || code === 'KeyF') && activeFile) {
        e.preventDefault();
        editorApiRef.current?.openFind();
      } else if (mod && !e.shiftKey && (key === 'h' || code === 'KeyH') && activeFile) {
        e.preventDefault();
        editorApiRef.current?.openFindReplace();
      } else if (mod && (e.key === '/' || code === 'Slash') && activeFile) {
        e.preventDefault();
        editorApiRef.current?.toggleLineComment();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeFile,
    diffPreviewCode,
    handleFormatDocument,
    handleSaveShortcut,
    isCommandPaletteOpen,
    isFullscreen,
    onCloseTab,
    onCycleTabs,
    onToggleSidebar,
  ]);

  const commandPaletteItems = useMemo(
    () => [
      {
        id: 'save',
        category: 'File',
        label: 'Save Current File',
        shortcut: 'Ctrl+S',
        icon: 'ri-save-line',
        action: handleSaveShortcut,
      },
      {
        id: 'new-file',
        category: 'File',
        label: 'Create New File',
        icon: 'ri-file-add-line',
        action: () => onNewFile?.(),
      },
      {
        id: 'close-tab',
        category: 'File',
        label: 'Close Active Tab',
        shortcut: 'Ctrl+W',
        icon: 'ri-close-line',
        action: () => activeFile?._id && onCloseTab?.(activeFile._id),
      },
      {
        id: 'next-tab',
        category: 'Navigation',
        label: 'Switch to Next Open Tab',
        shortcut: 'Ctrl+Tab',
        icon: 'ri-arrow-right-line',
        action: () => onCycleTabs?.(1),
      },
      {
        id: 'find',
        category: 'Edit',
        label: 'Find in File',
        shortcut: 'Ctrl+F',
        icon: 'ri-search-line',
        action: () => editorApiRef.current?.openFind(),
      },
      {
        id: 'replace',
        category: 'Edit',
        label: 'Find and Replace',
        shortcut: 'Ctrl+H',
        icon: 'ri-find-replace-line',
        action: () => editorApiRef.current?.openFindReplace(),
      },
      {
        id: 'comment',
        category: 'Edit',
        label: 'Toggle Line Comment',
        shortcut: 'Ctrl+/',
        icon: 'ri-code-line',
        action: () => editorApiRef.current?.toggleLineComment(),
      },
      {
        id: 'format',
        category: 'Edit',
        label: 'Format Document',
        shortcut: 'Ctrl+Alt+L',
        icon: 'ri-magic-line',
        action: handleFormatDocument,
      },
      {
        id: 'friday-ai',
        category: 'AI',
        label: isAiAssistantOpen ? 'Hide Friday AI Assistant' : 'Open Friday AI Assistant',
        shortcut: 'Ctrl+I',
        icon: 'ri-sparkling-fill',
        action: () => setIsAiAssistantOpen((prev) => !prev),
      },
      {
        id: 'friday-explain',
        category: 'AI',
        label: 'Friday AI: Explain Active File / Selection',
        icon: 'ri-question-answer-line',
        action: () => handleAskFridayAction('explain'),
      },
      {
        id: 'friday-review',
        category: 'AI',
        label: 'Friday AI: Security Review Active File / Selection',
        icon: 'ri-shield-check-line',
        action: () => handleAskFridayAction('review'),
      },
      {
        id: 'toggle-console',
        category: 'View',
        label: isBottomPanelOpen ? 'Hide Problems & Console' : 'Show Problems & Console',
        shortcut: 'Ctrl+`',
        icon: 'ri-terminal-line',
        action: () => setIsBottomPanelOpen((prev) => !prev),
      },
      {
        id: 'toggle-wrap',
        category: 'View',
        label: `Word Wrap: ${settings.wordWrap ? 'Disable' : 'Enable'}`,
        icon: 'ri-text-wrap',
        action: () => updateSettings({ wordWrap: !settings.wordWrap }),
      },
      {
        id: 'toggle-minimap',
        category: 'View',
        label: `Minimap: ${settings.minimap ? 'Hide' : 'Show'}`,
        icon: 'ri-layout-right-2-line',
        action: () => updateSettings({ minimap: !settings.minimap }),
      },
      {
        id: 'toggle-fullscreen',
        category: 'View',
        label: isFullscreen ? 'Exit Fullscreen Editor' : 'Enter Fullscreen Editor',
        icon: 'ri-fullscreen-line',
        action: () => setIsFullscreen((prev) => !prev),
      },
      {
        id: 'toggle-sidebar',
        category: 'View',
        label: isSidebarCollapsed ? 'Show File Explorer' : 'Hide File Explorer',
        shortcut: 'Ctrl+B',
        icon: 'ri-side-bar-line',
        action: () => onToggleSidebar?.(),
      },
      {
        id: 'toggle-readonly',
        category: 'Collaboration',
        label: serverReadOnly
          ? 'Read-Only Mode (Enforced by Permissions)'
          : isReadOnly
          ? 'Switch to Read-Write Mode'
          : 'Switch to Read-Only Mode',
        icon: isReadOnly ? 'ri-lock-line' : 'ri-lock-unlock-line',
        action: () => {
          if (!serverReadOnly) onToggleReadOnly?.();
        },
      },
      {
        id: 'monaco-palette',
        category: 'Editor',
        label: 'Monaco Quick Command Palette',
        shortcut: 'F1',
        icon: 'ri-terminal-box-line',
        action: () => editorApiRef.current?.openQuickCommand(),
      },
    ],
    [
      activeFile,
      handleAskFridayAction,
      handleFormatDocument,
      handleSaveShortcut,
      isAiAssistantOpen,
      isBottomPanelOpen,
      isFullscreen,
      isReadOnly,
      isSidebarCollapsed,
      onCloseTab,
      onCycleTabs,
      onNewFile,
      onToggleReadOnly,
      onToggleSidebar,
      serverReadOnly,
      settings.minimap,
      settings.wordWrap,
      updateSettings,
    ]
  );

  const containerClasses = isFullscreen
    ? 'fixed inset-0 z-40 flex h-screen w-screen flex-col bg-bg text-text overflow-hidden'
    : 'flex h-full w-full flex-col bg-bg text-text overflow-hidden';

  // Empty state when no file tab is active
  if (!activeFile) {
    return (
      <div className={containerClasses}>
        <EditorTabs
          openFiles={openFiles}
          activeFileId={null}
          saveStatuses={saveStatuses}
          onSelectTab={onSelectTab}
          onCloseTab={onCloseTab}
          onNewFile={onNewFile}
        />

        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-text-faint bg-bg">
          <div className="flex h-16 w-16 items-center justify-center rounded-[10px] border border-border bg-surface text-primary/70 mb-4">
            <i className="ri-code-box-line text-3xl" />
          </div>
          <p className="text-sm font-medium text-text">Volaitile Friday IDE</p>
          <p className="text-xs text-text-muted mt-1.5 max-w-sm leading-relaxed">
            Select a file from the explorer, create a new file, or open the command palette to begin editing.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5">
            {onNewFile && (
              <Button
                variant="primary"
                size="xs"
                onClick={onNewFile}
                icon={<i className="ri-file-add-line text-xs" />}
              >
                New File
              </Button>
            )}
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setIsCommandPaletteOpen(true)}
              icon={<i className="ri-command-line text-xs" />}
            >
              Command Palette ({formatShortcut('Ctrl+Shift+P')})
            </Button>
          </div>
        </div>

        <CommandPaletteModal
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          commands={commandPaletteItems}
          files={files}
          onSelectFile={onSelectTab}
        />
      </div>
    );
  }

  return (
    <div className={containerClasses}>
      {/* Top IDE Toolbar */}
      <EditorToolbar
        projectName={projectName}
        activeFile={activeFile}
        language={language}
        saveStatus={saveStatus}
        collabStatus={collabStatus}
        collaborators={collaborators}
        isReadOnly={isReadOnly}
        serverReadOnly={serverReadOnly}
        onToggleReadOnly={onToggleReadOnly}
        onReconnectCollab={onReconnectCollab}
        onRetrySave={onRetrySave}
        onSave={() => onSaveContent?.(activeFile._id)}
        onCopy={handleCopyContent}
        copied={copied}
        onFormat={handleFormatDocument}
        isAiAssistantOpen={isAiAssistantOpen}
        onToggleAiAssistant={() => setIsAiAssistantOpen((prev) => !prev)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

      {/* Multi-Tab Bar */}
      <EditorTabs
        openFiles={openFiles}
        activeFileId={activeFile._id}
        saveStatuses={saveStatuses}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onNewFile={onNewFile}
      />

      {/* Local Recovery Notice Banner */}
      {isRecovered && (
        <div className="flex items-center justify-between gap-3 border-b border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs">
          <div className="flex items-center gap-2 text-text-secondary">
            <i className="ri-history-line text-primary text-sm" />
            <span>
              Recovered unsaved edits for{' '}
              <span className="font-mono text-text">{activeFile.name}</span> from local backup.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="xs"
              onClick={() => onSaveContent?.(activeFile._id)}
            >
              Save to Server
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={onDiscardRecovery}
            >
              Discard Backup
            </Button>
          </div>
        </div>
      )}

      {/* Center Editor + Split Friday AI Assistant */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div className="relative flex-1 min-w-0 h-full bg-bg">
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-bg font-mono text-xs text-text-muted">
                Initializing Monaco IDE...
              </div>
            }
          >
            <MonacoCodePane
              fileId={activeFile._id}
              modelUriPath={modelUriPath}
              value={draftContent}
              language={language}
              settings={settings}
              yText={yText}
              awareness={awareness}
              isCollabSynced={isCollabSynced}
              isReadOnly={isReadOnly}
              onChange={onChangeContent}
              onLocalTyping={onLocalTyping}
              onCursorChange={setCursorState}
              onMarkersChange={setMarkers}
              onAskFridayAction={handleAskFridayAction}
              onFormatResult={handleFormatResult}
              onEditorApiReady={handleEditorApiReady}
            />
          </Suspense>
        </div>

        {/* Desktop Split Friday AI Assistant Panel */}
        {isAiAssistantOpen && (
          <div className="w-[360px] xl:w-[420px] shrink-0 h-full border-l border-border bg-surface z-20">
            <AiCodeAssistant
              isOpen={isAiAssistantOpen}
              onClose={() => setIsAiAssistantOpen(false)}
              activeFile={activeFile}
              draftContent={draftContent}
              projectId={projectId}
              selectionState={cursorState}
              externalAction={aiActionRequest}
              onInsertCode={handleInsertCode}
              onReplaceSelection={handleReplaceSelection}
              onRequestReplaceFile={(code) => setDiffPreviewCode(code)}
              onJumpToFileLine={handleJumpToFileLine}
              onOpenMultiDiff={(config) => setMultiDiffModal(config)}
              onAppliedMultiFileEdits={onAppliedMultiFileEdits}
            />
          </div>
        )}
      </div>

      {/* Optional Bottom Problems & Workspace Console */}
      <BottomWorkspacePanel
        isOpen={isBottomPanelOpen}
        activeTab={bottomPanelTab}
        onChangeTab={setBottomPanelTab}
        onClose={() => setIsBottomPanelOpen(false)}
        problems={markers.items || []}
        logs={workspaceLogs}
        onClearLogs={() => setWorkspaceLogs([])}
        onJumpToLine={(line, col) => editorApiRef.current?.revealPosition(line, col)}
      />

      {/* Bottom IDE Status Bar */}
      <EditorStatusBar
        language={language}
        cursorState={cursorState}
        markers={markers}
        settings={settings}
        saveStatus={saveStatus}
        collabStatus={collabStatus}
        collaboratorCount={collaborators.length}
        isReadOnly={isReadOnly}
        isBottomPanelOpen={isBottomPanelOpen}
        onToggleBottomPanel={() => setIsBottomPanelOpen((prev) => !prev)}
        onOpenProblems={() => {
          setBottomPanelTab('problems');
          setIsBottomPanelOpen(true);
        }}
        onToggleIndentation={handleToggleIndentation}
        onToggleWordWrap={() => updateSettings({ wordWrap: !settings.wordWrap })}
        onRetrySave={onRetrySave}
        onAskFridaySelection={(mode) => handleAskFridayAction(mode)}
      />

      {/* Command Palette */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        commands={commandPaletteItems}
        files={files}
        onSelectFile={onSelectTab}
      />

      {/* Safe Diff Preview Before Full-File Replacement */}
      {diffPreviewCode !== null && (
        <Suspense fallback={null}>
          <DiffPreviewModal
            isOpen={diffPreviewCode !== null}
            onClose={() => setDiffPreviewCode(null)}
            onConfirmApply={handleConfirmFullReplace}
            fileName={activeFile.path || activeFile.name}
            language={language}
            originalCode={draftContent}
            modifiedCode={diffPreviewCode || ''}
            liveContentByPath={liveContentByPath}
          />
        </Suspense>
      )}

      {/* Multi-File AI Diff Review Modal */}
      {multiDiffModal !== null && (
        <Suspense fallback={null}>
          <DiffPreviewModal
            isOpen={multiDiffModal !== null}
            onClose={() => setMultiDiffModal(null)}
            operations={multiDiffModal.operations}
            activeOperationId={multiDiffModal.activeOperationId}
            onSelectOperation={(id) =>
              setMultiDiffModal((prev) => (prev ? { ...prev, activeOperationId: id } : null))
            }
            onUpdateOperationContent={(targetId, code) => {
              multiDiffModal.onUpdateOperationContent?.(targetId, code);
              setMultiDiffModal((prev) =>
                prev
                  ? {
                      ...prev,
                      operations: prev.operations.map((op) =>
                        op.id === targetId ? { ...op, proposedContent: code } : op
                      ),
                    }
                  : null
              );
            }}
            onAcceptOperation={(targetId, code) => {
              multiDiffModal.onAcceptOperation?.(targetId, code);
              setMultiDiffModal((prev) =>
                prev
                  ? {
                      ...prev,
                      operations: prev.operations.map((op) =>
                        op.id === targetId
                          ? { ...op, decision: 'accepted', proposedContent: code ?? op.proposedContent }
                          : op
                      ),
                    }
                  : null
              );
            }}
            onRejectOperation={(targetId) => {
              multiDiffModal.onRejectOperation?.(targetId);
              setMultiDiffModal((prev) =>
                prev
                  ? {
                      ...prev,
                      operations: prev.operations.map((op) =>
                        op.id === targetId ? { ...op, decision: 'rejected' } : op
                      ),
                    }
                  : null
              );
            }}
            onAcceptAll={async () => {
              await multiDiffModal.onAcceptAll?.();
              setMultiDiffModal(null);
            }}
            onRejectAll={() => {
              multiDiffModal.onRejectAll?.();
              setMultiDiffModal(null);
            }}
            liveContentByPath={liveContentByPath}
          />
        </Suspense>
      )}
    </div>
  );
};

export default FileEditor;
