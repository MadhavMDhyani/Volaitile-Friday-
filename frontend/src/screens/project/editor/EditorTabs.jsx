import { useRef } from 'react';
import { getFileIconInfo } from '../../../utils/editorLanguage';
import { formatShortcut } from '../../../utils/platform';

export const EditorTabs = ({
  openFiles = [],
  activeFileId,
  saveStatuses = {},
  onSelectTab,
  onCloseTab,
  onNewFile,
}) => {
  const scrollContainerRef = useRef(null);

  const handleWheel = (e) => {
    if (!scrollContainerRef.current) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      scrollContainerRef.current.scrollLeft += e.deltaY;
    }
  };

  if (openFiles.length === 0) {
    return null;
  }

  return (
    <div className="flex h-9 shrink-0 items-center border-b border-white/[0.08] bg-bg/95 select-none">
      <div
        ref={scrollContainerRef}
        onWheel={handleWheel}
        role="tablist"
        aria-label="Open editor tabs"
        className="flex flex-1 items-center overflow-x-auto overflow-y-hidden h-full no-scrollbar"
      >
        {openFiles.map((file) => {
          const isActive = file._id === activeFileId;
          const status = saveStatuses[file._id] || 'saved';
          const isDirty = status === 'unsaved' || status === 'saving';
          const isError = status === 'error';
          const { icon, colorClass } = getFileIconInfo(file.name || file.path);

          return (
            <div
              key={file._id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => onSelectTab?.(file._id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab?.(file._id);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTab?.(file._id);
                }
              }}
              title={file.path || file.name}
              className={`group relative flex h-full max-w-[200px] min-w-[110px] shrink-0 cursor-pointer items-center gap-2 border-r border-white/[0.06] px-3 text-xs font-mono transition-colors ${
                isActive
                  ? 'bg-surface text-white'
                  : 'bg-transparent text-text-muted hover:bg-white/[0.03] hover:text-text-secondary'
              }`}
            >
              {/* Active top accent bar */}
              {isActive && (
                <span
                  className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-primary via-glow to-accent"
                  aria-hidden="true"
                />
              )}

              <i className={`${icon} ${colorClass} shrink-0 text-xs`} aria-hidden="true" />

              <span className="truncate flex-1 text-[11px]">{file.name}</span>

              {/* Unsaved / Error / Close action slot */}
              <div className="flex items-center gap-1 shrink-0">
                {(isDirty || isError) && (
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      isError
                        ? 'bg-red-400'
                        : status === 'saving'
                        ? 'bg-accent animate-pulse'
                        : 'bg-primary'
                    }`}
                    title={
                      isError
                        ? 'Save failed'
                        : status === 'saving'
                        ? 'Saving...'
                        : 'Unsaved changes'
                    }
                  />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab?.(file._id);
                  }}
                  className={`flex h-4 w-4 items-center justify-center rounded transition-opacity hover:bg-white/[0.1] hover:text-white focus-ring ${
                    isActive
                      ? 'opacity-80 hover:opacity-100'
                      : 'opacity-0 group-hover:opacity-100'
                  }`}
                  title={`Close ${file.name} (${formatShortcut('Ctrl+W')})`}
                  aria-label={`Close ${file.name}`}
                >
                  <i className="ri-close-line text-xs" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {onNewFile && (
        <button
          type="button"
          onClick={onNewFile}
          className="flex h-full w-9 shrink-0 items-center justify-center border-l border-white/[0.06] text-text-muted hover:bg-white/[0.04] hover:text-white transition-colors focus-ring"
          title="New File"
          aria-label="Create new file"
        >
          <i className="ri-add-line text-sm" />
        </button>
      )}
    </div>
  );
};

export default EditorTabs;
