import { getLanguageDisplayName } from '../../../utils/editorLanguage';
import { formatShortcut } from '../../../utils/platform';

export const EditorStatusBar = ({
  language,
  cursorState,
  markers,
  settings,
  saveStatus,
  collabStatus = 'disconnected',
  collaboratorCount = 0,
  isReadOnly = false,
  isBottomPanelOpen,
  onToggleBottomPanel,
  onOpenProblems,
  onToggleIndentation,
  onToggleWordWrap,
  onRetrySave,
  onAskFridaySelection,
}) => {
  const { lineNumber = 1, column = 1, selectionLength = 0, selectedLineCount = 0, hasSelection } =
    cursorState || {};
  const { errors = 0, warnings = 0 } = markers || {};

  return (
    <footer
      className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-white/[0.08] bg-surface px-3.5 font-mono text-[11px] text-text-muted select-none"
      aria-label="Editor status bar"
    >
      {/* Left: Save State, Diagnostics, Console Toggle, Selection AI Actions */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              saveStatus === 'error'
                ? 'bg-red-400'
                : saveStatus === 'saving'
                ? 'bg-accent animate-pulse'
                : saveStatus === 'unsaved'
                ? 'bg-primary animate-pulse'
                : 'bg-primary/70'
            }`}
          />
          <span className="text-[10px]">
            {saveStatus === 'saving'
              ? 'Saving'
              : saveStatus === 'unsaved'
              ? 'Modified'
              : saveStatus === 'error'
              ? 'Sync Failed'
              : 'Synced'}
          </span>
          {saveStatus === 'error' && onRetrySave && (
            <button
              type="button"
              onClick={onRetrySave}
              className="text-[10px] text-red-400 underline hover:text-red-300 cursor-pointer"
            >
              Retry
            </button>
          )}
        </span>

        {/* Collaboration indicator */}
        <span
          className="flex items-center gap-1.5 border-l border-white/[0.1] pl-2.5 text-[10px]"
          title={`Real-time collaboration: ${collabStatus} (${collaboratorCount} connected)`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              collabStatus === 'connected'
                ? 'bg-primary'
                : collabStatus === 'connecting' || collabStatus === 'reconnecting'
                ? 'bg-amber-400 animate-pulse'
                : 'bg-white/30'
            }`}
          />
          <span className={collabStatus === 'connected' ? 'text-text-secondary' : 'text-text-muted'}>
            {collabStatus === 'connected'
              ? `Live (${collaboratorCount})`
              : collabStatus === 'reconnecting'
              ? 'Reconnecting'
              : collabStatus === 'connecting'
              ? 'Joining...'
              : 'Offline'}
          </span>
          {isReadOnly && (
            <span className="rounded bg-amber-400/15 px-1 text-[9px] text-amber-300 border border-amber-400/30">
              RO
            </span>
          )}
        </span>

        {/* Diagnostics count */}
        <button
          type="button"
          onClick={onOpenProblems}
          className={`flex items-center gap-2 text-[10px] rounded px-1.5 py-0.5 transition-colors hover:bg-white/[0.06] cursor-pointer ${
            errors > 0 || warnings > 0
              ? 'text-text-secondary'
              : 'text-text-muted'
          }`}
          title="View Problems panel"
          aria-label={`${errors} errors, ${warnings} warnings`}
        >
          <span className={`flex items-center gap-1 ${errors > 0 ? 'text-red-400' : ''}`}>
            <i className="ri-close-circle-line text-[11px]" />
            {errors}
          </span>
          <span className={`flex items-center gap-1 ${warnings > 0 ? 'text-amber-300' : ''}`}>
            <i className="ri-alert-line text-[11px]" />
            {warnings}
          </span>
        </button>

        {/* Bottom Console Toggle */}
        <button
          type="button"
          onClick={onToggleBottomPanel}
          className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors cursor-pointer ${
            isBottomPanelOpen
              ? 'bg-white/[0.1] text-white'
              : 'text-text-muted hover:bg-white/[0.06] hover:text-white'
          }`}
          title={`Toggle Problems & Workspace Log (${formatShortcut('Ctrl+`')})`}
        >
          <i className="ri-terminal-line text-[11px]" />
          <span>Console</span>
        </button>

        {/* Quick selection actions for Friday AI */}
        {hasSelection && onAskFridaySelection && (
          <div className="flex items-center gap-1.5 border-l border-white/[0.1] pl-3">
            <span className="text-[10px] text-accent">
              {selectedLineCount > 1 ? `${selectedLineCount} lines` : `${selectionLength} chars`}
            </span>
            <button
              type="button"
              onClick={() => onAskFridaySelection('explain')}
              className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary hover:bg-primary/20 transition-colors cursor-pointer"
              title="Ask Friday to explain selected code"
            >
              Explain
            </button>
            <button
              type="button"
              onClick={() => onAskFridaySelection('review')}
              className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent hover:bg-accent/20 transition-colors cursor-pointer"
              title="Ask Friday to review selected code"
            >
              Review
            </button>
          </div>
        )}
      </div>

      {/* Right: Cursor, Indentation, Encoding, EOL, Wrap, Language */}
      <div className="flex items-center gap-3 shrink-0 text-[10px]">
        <span className="tabular-nums text-text-secondary">
          Ln {lineNumber}, Col {column}
          {selectionLength > 0 && (
            <span className="text-text-muted"> ({selectionLength} selected)</span>
          )}
        </span>

        <button
          type="button"
          onClick={onToggleIndentation}
          className="inline-flex items-center rounded px-1.5 py-0.5 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          title="Click to cycle indentation (2 spaces / 4 spaces / Tabs)"
        >
          {settings.insertSpaces ? `Spaces: ${settings.tabSize}` : `Tabs: ${settings.tabSize}`}
        </button>

        <span className="text-text-muted">UTF-8</span>

        <span className="text-text-muted">LF</span>

        <button
          type="button"
          onClick={onToggleWordWrap}
          className="inline-flex items-center rounded px-1.5 py-0.5 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          title="Toggle Word Wrap"
        >
          Wrap: {settings.wordWrap ? 'On' : 'Off'}
        </button>

        <span className="font-medium text-primary">
          {getLanguageDisplayName(language)}
        </span>
      </div>
    </footer>
  );
};

export default EditorStatusBar;
