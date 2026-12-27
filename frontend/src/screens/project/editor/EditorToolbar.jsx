import { useState, useRef, useEffect } from 'react';
import Button from '../../../components/Button';
import CollaboratorsPresence from './CollaboratorsPresence';
import { getLanguageDisplayName } from '../../../utils/editorLanguage';
import { LIVE_TEMPLATE_GROUPS } from '../../../utils/javaSnippets';
import { formatShortcut } from '../../../utils/platform';

const SHORTCUT_REFERENCE = [
  { keys: 'Ctrl+Alt+L', desc: 'Format code (Prettier)' },
  { keys: 'Ctrl+D', desc: 'Duplicate line or selection' },
  { keys: 'Tab / Enter', desc: 'Expand template or Emmet' },
  { keys: 'Ctrl+.', desc: 'Quick fix (Fix with Friday AI)' },
  { keys: 'Ctrl+/', desc: 'Toggle line comment' },
  { keys: 'Ctrl+F / H', desc: 'Find / Find and replace' },
  { keys: 'Ctrl+S', desc: 'Save active file' },
  { keys: 'Ctrl+Shift+P', desc: 'Command palette' },
  { keys: 'Ctrl+I', desc: 'Toggle Friday AI' },
];

export const EditorToolbar = ({
  projectName,
  activeFile,
  language,
  saveStatus,
  collabStatus = 'disconnected',
  collaborators = [],
  isReadOnly = false,
  serverReadOnly = false,
  onToggleReadOnly,
  onReconnectCollab,
  onRetrySave,
  onSave,
  onCopy,
  copied,
  onFormat,
  isAiAssistantOpen,
  onToggleAiAssistant,
  isFullscreen,
  onToggleFullscreen,
  isSidebarCollapsed,
  onToggleSidebar,
  onOpenCommandPalette,
  settings,
  onUpdateSettings,
}) => {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const settingsRef = useRef(null);
  const shortcutsRef = useRef(null);

  useEffect(() => {
    if (!isSettingsOpen && !isShortcutsOpen) return;
    const handleOutside = (e) => {
      if (isSettingsOpen && settingsRef.current && !settingsRef.current.contains(e.target)) {
        setIsSettingsOpen(false);
      }
      if (isShortcutsOpen && shortcutsRef.current && !shortcutsRef.current.contains(e.target)) {
        setIsShortcutsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isSettingsOpen, isShortcutsOpen]);

  const renderStatus = () => {
    switch (saveStatus) {
      case 'saving':
        return (
          <span className="flex items-center gap-1.5 text-accent font-mono text-xs">
            <svg
              className="animate-spin h-3 w-3 text-current"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span>Saving...</span>
          </span>
        );
      case 'unsaved':
        return (
          <span className="flex items-center gap-1.5 text-text-secondary font-mono text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            <span>Unsaved changes</span>
          </span>
        );
      case 'error':
        return (
          <span className="flex items-center gap-1.5 text-red-400 font-mono text-xs">
            <i className="ri-error-warning-line text-xs" />
            <span>Save failed</span>
            {onRetrySave && (
              <button
                type="button"
                onClick={onRetrySave}
                className="underline hover:text-red-300 ml-0.5 cursor-pointer focus-ring rounded px-0.5"
              >
                Retry
              </button>
            )}
          </span>
        );
      case 'saved':
      default:
        return (
          <span className="flex items-center gap-1.5 text-text-muted font-mono text-xs">
            <i className="ri-check-line text-xs text-primary" />
            <span>Saved</span>
          </span>
        );
    }
  };

  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 text-xs select-none">
      {/* Left: Explorer toggle & File Path */}
      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-border bg-raised text-muted hover:text-text hover:border-border-strong transition-colors focus-ring cursor-pointer"
            title={`${isSidebarCollapsed ? 'Show Explorer' : 'Hide Explorer'} (${formatShortcut('Ctrl+B')})`}
            aria-label={isSidebarCollapsed ? 'Show file explorer' : 'Hide file explorer'}
          >
            <i className={isSidebarCollapsed ? 'ri-side-bar-fill text-xs' : 'ri-side-bar-line text-xs'} />
          </button>
        )}

        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden font-mono text-xs">
          {projectName && (
            <>
              <span className="hidden 2xl:inline max-w-[140px] truncate text-muted shrink-0">
                {projectName}
              </span>
              <span className="hidden 2xl:inline text-muted shrink-0">/</span>
            </>
          )}
          <span
            className="truncate font-medium text-text min-w-0"
            title={activeFile.path || activeFile.name}
          >
            {activeFile.path || activeFile.name}
          </span>
          <span className="hidden 2xl:inline-flex shrink-0 items-center rounded-[6px] border border-border bg-raised px-1.5 py-0.5 text-xs text-muted">
            {getLanguageDisplayName(language)}
          </span>
        </div>
      </div>

      {/* Right: Collaborators + Save Status + IDE Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <CollaboratorsPresence
          collabStatus={collabStatus}
          collaborators={collaborators}
          isReadOnly={isReadOnly}
          serverReadOnly={serverReadOnly}
          onToggleReadOnly={onToggleReadOnly}
          onReconnect={onReconnectCollab}
        />

        <div className="h-3.5 w-[1px] bg-border" />

        <div className="mr-0.5">{renderStatus()}</div>

        <div className="h-3.5 w-[1px] bg-border" />

        {/* Friday AI Toggle */}
        <Button
          variant={isAiAssistantOpen ? 'primary' : 'ghost'}
          size="xs"
          onClick={onToggleAiAssistant}
          icon={
            <i
              className={`ri-sparkling-fill text-xs ${
                isAiAssistantOpen ? 'text-bg' : 'text-primary'
              }`}
            />
          }
          title={`Toggle Friday AI Assistant (${formatShortcut('Ctrl+I')})`}
          aria-label="Toggle Friday AI Assistant"
          aria-pressed={isAiAssistantOpen}
        >
          <span>Friday AI</span>
        </Button>

        {/* Format Document */}
        <Button
          variant="ghost"
          size="xs"
          onClick={onFormat}
          icon={<i className="ri-magic-line text-xs" />}
          title={`Format Document (${formatShortcut('Ctrl+Alt+L')})`}
          aria-label="Format document"
        >
          <span>Format</span>
        </Button>

        {/* Shortcuts & Live Templates Popover */}
        <div className="relative" ref={shortcutsRef}>
          <Button
            variant={isShortcutsOpen ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => {
              setIsSettingsOpen(false);
              setIsShortcutsOpen((prev) => !prev);
            }}
            icon={<i className="ri-keyboard-box-line text-xs" />}
            title="Editor Shortcuts & Live Templates"
            aria-label="Shortcuts"
            aria-expanded={isShortcutsOpen}
          >
            <span>Shortcuts</span>
          </Button>

          {isShortcutsOpen && (
            <div className="absolute right-0 top-9 z-50 w-80 max-h-[70vh] overflow-y-auto rounded-[10px] border border-border bg-surface p-3.5 animate-scale-in text-xs">
              <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                <span className="font-mono text-xs font-medium text-text">
                  Shortcuts &amp; Templates
                </span>
                <button
                  type="button"
                  onClick={() => setIsShortcutsOpen(false)}
                  className="text-muted hover:text-text rounded p-0.5 focus-ring"
                  aria-label="Close shortcuts"
                >
                  <i className="ri-close-line text-sm" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 font-mono text-xs font-medium text-primary">
                    Keyboard Shortcuts
                  </div>
                  <ul className="space-y-1">
                    {SHORTCUT_REFERENCE.map((item) => (
                      <li
                        key={item.keys}
                        className="flex items-center justify-between gap-2 text-xs text-muted"
                      >
                        <span>{item.desc}</span>
                        <kbd className="shrink-0 rounded-[4px] border border-border bg-raised px-1.5 py-0.5 font-mono text-xs text-text">
                          {formatShortcut(item.keys)}
                        </kbd>
                      </li>
                    ))}
                  </ul>
                </div>

                {LIVE_TEMPLATE_GROUPS.map((group) => (
                  <div key={group.language} className="border-t border-border pt-2.5">
                    <div className="mb-1.5 font-mono text-xs font-medium text-primary">
                      {group.language} Live Templates
                    </div>
                    <ul className="space-y-1">
                      {group.items.map((tpl) => (
                        <li
                          key={`${group.language}-${tpl.trigger}`}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <code className="shrink-0 rounded-[4px] border border-border bg-raised px-1.5 py-0.5 font-mono text-xs text-text">
                            {tpl.trigger}
                          </code>
                          <span className="truncate font-mono text-xs text-muted" title={tpl.detail}>
                            {tpl.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}

                <div className="border-t border-border pt-2.5 text-xs text-muted">
                  <span className="font-mono text-text">Emmet:</span> HTML, CSS, and JSX abbreviations expand with{' '}
                  <kbd className="rounded-[4px] border border-border bg-raised px-1 py-0.5 font-mono text-xs text-text">
                    Tab
                  </kbd>
                  .
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Command Palette */}
        <Button
          variant="ghost"
          size="xs"
          onClick={onOpenCommandPalette}
          icon={<i className="ri-terminal-box-line text-xs" />}
          title={`Command Palette (${formatShortcut('Ctrl+Shift+P')})`}
          aria-label="Open command palette"
        />

        {/* Editor Settings Popover */}
        <div className="relative" ref={settingsRef}>
          <Button
            variant={isSettingsOpen ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => setIsSettingsOpen((prev) => !prev)}
            icon={<i className="ri-settings-4-line text-xs" />}
            title="Editor Settings"
            aria-label="Editor settings"
            aria-expanded={isSettingsOpen}
          />

          {isSettingsOpen && (
            <div className="absolute right-0 top-9 z-50 w-64 rounded-[10px] border border-glass-border bg-raised p-3.5 animate-scale-in text-xs">
              <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                <span className="font-mono text-xs font-medium font-medium text-text-secondary">
                  Editor Settings
                </span>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="text-text-muted hover:text-text rounded p-0.5 focus-ring"
                  aria-label="Close settings"
                >
                  <i className="ri-close-line text-sm" />
                </button>
              </div>

              <div className="space-y-3 font-sans">
                {/* Font Size */}
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Font Size</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ fontSize: Math.max(11, settings.fontSize - 1) })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-raised hover:border-accent text-text"
                      aria-label="Decrease font size"
                    >
                      -
                    </button>
                    <span className="w-8 text-center text-xs">{settings.fontSize}px</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ fontSize: Math.min(22, settings.fontSize + 1) })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-raised hover:border-accent text-text"
                      aria-label="Increase font size"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Tab Size & Indentation */}
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Indentation</span>
                  <div className="flex items-center gap-1 font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ tabSize: 2, insertSpaces: true })}
                      className={`rounded-md px-2 py-1 border ${
                        settings.tabSize === 2 && settings.insertSpaces
                          ? 'border-primary/50 bg-primary/15 text-primary'
                          : 'border-border bg-raised text-text-muted hover:text-text'
                      }`}
                    >
                      2 sp
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ tabSize: 4, insertSpaces: true })}
                      className={`rounded-md px-2 py-1 border ${
                        settings.tabSize === 4 && settings.insertSpaces
                          ? 'border-primary/50 bg-primary/15 text-primary'
                          : 'border-border bg-raised text-text-muted hover:text-text'
                      }`}
                    >
                      4 sp
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ insertSpaces: false })}
                      className={`rounded-md px-2 py-1 border ${
                        !settings.insertSpaces
                          ? 'border-primary/50 bg-primary/15 text-primary'
                          : 'border-border bg-raised text-text-muted hover:text-text'
                      }`}
                    >
                      Tab
                    </button>
                  </div>
                </div>

                {/* Toggles */}
                {[
                  { key: 'wordWrap', label: 'Word Wrap' },
                  { key: 'minimap', label: 'Minimap' },
                  { key: 'lineNumbers', label: 'Line Numbers' },
                  { key: 'renderWhitespace', label: 'Show Whitespace' },
                  { key: 'formatOnType', label: 'Format on Type' },
                  { key: 'inlineErrors', label: 'Inline Errors' },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between py-0.5 text-text-secondary hover:text-text"
                  >
                    <span>{label}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings[key])}
                      onClick={() => onUpdateSettings({ [key]: !settings[key] })}
                      className={`relative h-5 w-9 rounded-full border transition-colors ${
                        settings[key]
                          ? 'border-primary/50 bg-primary/30'
                          : 'border-border bg-raised'
                      }`}
                    >
                      <span
                        className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                          settings[key]
                            ? 'translate-x-4 bg-primary'
                            : 'translate-x-0.5 bg-raised'
                        }`}
                      />
                    </button>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Copy */}
        <Button
          variant="ghost"
          size="xs"
          onClick={onCopy}
          icon={
            copied ? (
              <i className="ri-check-line text-primary text-xs" />
            ) : (
              <i className="ri-file-copy-line text-xs" />
            )
          }
          title="Copy file content"
          aria-label="Copy file content"
        />

        {/* Save */}
        <Button
          variant={saveStatus === 'unsaved' || saveStatus === 'error' ? 'primary' : 'secondary'}
          size="xs"
          onClick={onSave}
          disabled={isReadOnly || saveStatus === 'saved' || saveStatus === 'saving'}
          icon={<i className="ri-save-line text-xs" />}
          title={
            isReadOnly
              ? 'Read-Only mode is active'
              : `Save file (${formatShortcut('Ctrl+S')})`
          }
          aria-label="Save file"
        >
          <span>Save</span>
        </Button>

        {/* Fullscreen Toggle */}
        <Button
          variant="ghost"
          size="xs"
          onClick={onToggleFullscreen}
          icon={
            <i
              className={
                isFullscreen ? 'ri-fullscreen-exit-line text-xs' : 'ri-fullscreen-line text-xs'
              }
            />
          }
          title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Editor'}
          aria-label={isFullscreen ? 'Exit fullscreen editor' : 'Enter fullscreen editor'}
        />
      </div>
    </div>
  );
};

export default EditorToolbar;
