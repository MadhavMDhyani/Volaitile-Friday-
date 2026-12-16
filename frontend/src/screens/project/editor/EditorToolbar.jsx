import { useState, useRef, useEffect } from 'react';
import Button from '../../../components/Button';
import CollaboratorsPresence from './CollaboratorsPresence';
import { getLanguageDisplayName } from '../../../utils/editorLanguage';
import { formatShortcut } from '../../../utils/platform';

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
  const settingsRef = useRef(null);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleOutside = (e) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setIsSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isSettingsOpen]);

  const renderStatus = () => {
    switch (saveStatus) {
      case 'saving':
        return (
          <span className="flex items-center gap-1.5 text-accent font-mono text-[11px]">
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
          <span className="flex items-center gap-1.5 text-text-secondary font-mono text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            <span>Unsaved changes</span>
          </span>
        );
      case 'error':
        return (
          <span className="flex items-center gap-1.5 text-red-400 font-mono text-[11px]">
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
          <span className="flex items-center gap-1.5 text-text-muted font-mono text-[11px]">
            <i className="ri-check-line text-xs text-primary" />
            <span>Saved</span>
          </span>
        );
    }
  };

  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-surface px-3.5 text-xs select-none">
      {/* Left: Explorer toggle, Project Name & File Path */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white hover:border-white/20 transition-colors focus-ring cursor-pointer"
            title={`${isSidebarCollapsed ? 'Show Explorer' : 'Hide Explorer'} (${formatShortcut('Ctrl+B')})`}
            aria-label={isSidebarCollapsed ? 'Show file explorer' : 'Hide file explorer'}
          >
            <i className={isSidebarCollapsed ? 'ri-side-bar-fill text-xs' : 'ri-side-bar-line text-xs'} />
          </button>
        )}

        <div className="flex items-center gap-1.5 min-w-0 font-mono text-[11px]">
          {projectName && (
            <>
              <span className="max-w-[160px] truncate text-text-muted">
                {projectName}
              </span>
              <span className="text-text-faint">/</span>
            </>
          )}
          <span
            className="truncate font-medium text-white"
            title={activeFile.path || activeFile.name}
          >
            {activeFile.path || activeFile.name}
          </span>
          <span className="inline-flex shrink-0 items-center rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-text-secondary">
            {getLanguageDisplayName(language)}
          </span>
        </div>
      </div>

      {/* Right: Collaborators + Save Status + IDE Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <CollaboratorsPresence
          collabStatus={collabStatus}
          collaborators={collaborators}
          isReadOnly={isReadOnly}
          serverReadOnly={serverReadOnly}
          onToggleReadOnly={onToggleReadOnly}
          onReconnect={onReconnectCollab}
        />

        <div className="h-3.5 w-[1px] bg-white/[0.1]" />

        <div className="mr-0.5">{renderStatus()}</div>

        <div className="h-3.5 w-[1px] bg-white/[0.1]" />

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
          title={`Format Document (${formatShortcut('Alt+Shift+F')})`}
          aria-label="Format document"
        >
          <span>Format</span>
        </Button>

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
            <div className="absolute right-0 top-9 z-50 w-64 rounded-2xl border border-glass-border bg-raised/95 p-3.5 shadow-2xl backdrop-blur-xl animate-scale-in text-xs">
              <div className="mb-2.5 flex items-center justify-between border-b border-white/[0.08] pb-2">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  Editor Settings
                </span>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="text-text-muted hover:text-white rounded p-0.5 focus-ring"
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
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-white/[0.04] hover:border-accent text-white"
                      aria-label="Decrease font size"
                    >
                      -
                    </button>
                    <span className="w-8 text-center text-[11px]">{settings.fontSize}px</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ fontSize: Math.min(22, settings.fontSize + 1) })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-white/[0.04] hover:border-accent text-white"
                      aria-label="Increase font size"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Tab Size & Indentation */}
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Indentation</span>
                  <div className="flex items-center gap-1 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ tabSize: 2, insertSpaces: true })}
                      className={`rounded-md px-2 py-1 border ${
                        settings.tabSize === 2 && settings.insertSpaces
                          ? 'border-primary/50 bg-primary/15 text-primary'
                          : 'border-white/[0.1] bg-white/[0.03] text-text-muted hover:text-white'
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
                          : 'border-white/[0.1] bg-white/[0.03] text-text-muted hover:text-white'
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
                          : 'border-white/[0.1] bg-white/[0.03] text-text-muted hover:text-white'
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
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between py-0.5 text-text-secondary hover:text-white"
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
                          : 'border-white/[0.15] bg-white/[0.06]'
                      }`}
                    >
                      <span
                        className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                          settings[key]
                            ? 'translate-x-4 bg-primary'
                            : 'translate-x-0.5 bg-white/50'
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
