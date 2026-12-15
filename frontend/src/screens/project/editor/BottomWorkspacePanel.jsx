export const BottomWorkspacePanel = ({
  isOpen,
  activeTab = 'problems',
  onChangeTab,
  onClose,
  problems = [],
  logs = [],
  onClearLogs,
  onJumpToLine,
}) => {
  if (!isOpen) return null;

  return (
    <section
      className="flex h-44 shrink-0 flex-col border-t border-white/[0.08] bg-bg select-none"
      aria-label="Workspace problems and console"
    >
      {/* Header Tabs */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.08] bg-surface px-3 text-[11px] font-mono">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeTab?.('problems')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
              activeTab === 'problems'
                ? 'bg-white/[0.08] text-white'
                : 'text-text-muted hover:text-white'
            }`}
          >
            <span>Problems</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                problems.length > 0
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-white/[0.06] text-text-muted'
              }`}
            >
              {problems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab?.('console')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
              activeTab === 'console'
                ? 'bg-white/[0.08] text-white'
                : 'text-text-muted hover:text-white'
            }`}
          >
            <span>Workspace Log</span>
            <span className="rounded-full bg-white/[0.06] px-1.5 py-0.2 text-[10px] text-text-muted tabular-nums">
              {logs.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'console' && logs.length > 0 && onClearLogs && (
            <button
              type="button"
              onClick={onClearLogs}
              className="rounded px-2 py-0.5 text-[10px] text-text-muted hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-5 w-5 items-center justify-center rounded text-text-muted hover:bg-white/[0.08] hover:text-white transition-colors focus-ring cursor-pointer"
            title="Close Panel"
            aria-label="Close bottom panel"
          >
            <i className="ri-close-line text-sm" />
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px]">
        {activeTab === 'problems' ? (
          problems.length === 0 ? (
            <div className="flex h-full items-center justify-center text-text-faint">
              No syntax or validation problems detected in the active file.
            </div>
          ) : (
            <ul className="space-y-1">
              {problems.map((p, idx) => (
                <li key={`${p.lineNumber}-${p.column}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => onJumpToLine?.(p.lineNumber, p.column)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <i
                        className={
                          p.severity === 'error'
                            ? 'ri-close-circle-line text-red-400 shrink-0'
                            : 'ri-alert-line text-amber-300 shrink-0'
                        }
                      />
                      <span className="truncate text-text-secondary">{p.message}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-text-faint tabular-nums">
                      Ln {p.lineNumber}, Col {p.column}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : logs.length === 0 ? (
          <div className="flex h-full items-center justify-center text-text-faint">
            Workspace events (saves, formatting, AI actions) will appear here.
          </div>
        ) : (
          <ul className="space-y-1">
            {logs.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start gap-2.5 rounded px-2 py-1 text-text-secondary"
              >
                <span className="shrink-0 text-[10px] text-text-faint tabular-nums">
                  {entry.time}
                </span>
                <span
                  className={`shrink-0 text-[10px] uppercase ${
                    entry.level === 'error'
                      ? 'text-red-400'
                      : entry.level === 'success'
                      ? 'text-primary'
                      : 'text-accent'
                  }`}
                >
                  [{entry.source}]
                </span>
                <span className="break-words">{entry.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default BottomWorkspacePanel;
