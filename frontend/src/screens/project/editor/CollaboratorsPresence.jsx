import { useState, useRef, useEffect } from 'react';

const STATUS_META = {
  connected: {
    label: 'Live',
    dotClass: 'bg-success',
    badgeClass: 'border-success-border bg-success-bg text-success',
  },
  connecting: {
    label: 'Connecting...',
    dotClass: 'bg-primary',
    badgeClass: 'border-border bg-primary-tint text-primary',
  },
  reconnecting: {
    label: 'Reconnecting...',
    dotClass: 'bg-warning',
    badgeClass: 'border-warning-border bg-warning-bg text-warning',
  },
  disconnected: {
    label: 'Offline',
    dotClass: 'bg-danger',
    badgeClass: 'border-danger-border bg-danger-bg text-danger',
  },
};

export const CollaboratorsPresence = ({
  collabStatus = 'disconnected',
  collaborators = [],
  isReadOnly = false,
  serverReadOnly = false,
  onToggleReadOnly,
  onReconnect,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const meta = STATUS_META[collabStatus] || STATUS_META.disconnected;
  const visibleAvatars = collaborators.slice(0, 4);
  const overflowCount = Math.max(0, collaborators.length - visibleAvatars.length);
  const activeCount = collaborators.length;

  return (
    <div className="relative flex items-center gap-1.5" ref={containerRef}>
      <button
        type="button"
        onClick={() => !serverReadOnly && onToggleReadOnly?.()}
        disabled={serverReadOnly}
        className={`flex h-6 items-center gap-1 rounded-[6px] border px-2 font-mono text-xs transition-colors focus-ring ${
          isReadOnly
            ? 'border-warning-border bg-warning-bg text-warning'
            : 'border-border bg-raised text-muted hover:text-text hover:border-border-strong'
        } ${serverReadOnly ? 'cursor-not-allowed opacity-85' : 'cursor-pointer'}`}
        title={
          serverReadOnly
            ? 'Read-only access enforced by server permissions'
            : isReadOnly
            ? 'Read-Only View enabled (click to allow editing)'
            : 'Toggle Read-Only View'
        }
        aria-label={isReadOnly ? 'Read-Only active' : 'Switch to Read-Only mode'}
      >
        <i className={isReadOnly ? 'ri-lock-line text-xs' : 'ri-lock-unlock-line text-xs'} />
        {isReadOnly && <span>Read-Only</span>}
      </button>

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex h-6 items-center gap-1.5 rounded-full border px-2.5 font-mono text-xs transition-colors cursor-pointer focus-ring ${meta.badgeClass}`}
        title={`Collaboration: ${meta.label} · ${activeCount} connected`}
        aria-expanded={isOpen}
        aria-label={`Collaboration status ${meta.label}, ${activeCount} active users`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
        <span>{meta.label}</span>
        {activeCount > 0 && (
          <span className="border-l border-border pl-1.5 text-text tabular-nums">
            {activeCount}
          </span>
        )}
      </button>

      {visibleAvatars.length > 0 && (
        <div className="flex items-center -space-x-1.5 pl-0.5" aria-label="Active collaborators">
          {visibleAvatars.map((c) => (
            <button
              key={c.clientId}
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              style={{
                borderColor: c.color,
                backgroundColor: 'var(--raised)',
                color: c.color,
              }}
              className="relative flex h-6 w-6 items-center justify-center rounded-full border text-xs font-mono font-medium ring-2 ring-surface cursor-pointer"
              title={`${c.name}${c.isSelf ? ' (You)' : ''} — ${
                c.readOnly ? 'Read-Only' : c.status === 'editing' ? 'Editing' : 'Viewing'
              }`}
            >
              {c.initials}
              {c.status === 'editing' && !c.readOnly && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface bg-success"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
          {overflowCount > 0 && (
            <button
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-raised text-xs font-mono text-text ring-2 ring-surface cursor-pointer"
              title={`${overflowCount} more collaborators`}
            >
              +{overflowCount}
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div className="absolute right-0 top-8 z-50 w-72 rounded-[10px] border border-border bg-surface p-3 animate-scale-in text-xs">
          <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
              <span className="font-mono text-xs font-medium text-text">
                Session: {meta.label}
              </span>
            </div>
            {collabStatus === 'disconnected' && onReconnect && (
              <button
                type="button"
                onClick={onReconnect}
                className="rounded-[6px] border border-primary bg-primary-tint px-2 py-0.5 font-mono text-xs text-primary hover:bg-raised cursor-pointer"
              >
                Reconnect
              </button>
            )}
          </div>

          {collaborators.length === 0 ? (
            <p className="py-2 text-xs text-muted">
              No active editors in this file room.
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
              {collaborators.map((c) => (
                <li
                  key={c.clientId}
                  className="flex items-center justify-between gap-2 rounded-[6px] border border-border bg-raised px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={{
                        borderColor: c.color,
                        backgroundColor: 'var(--surface)',
                        color: c.color,
                      }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-medium"
                    >
                      {c.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-text">
                        {c.name}
                        {c.isSelf && (
                          <span className="ml-1 text-xs text-muted">(You)</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-xs ${
                      c.readOnly
                        ? 'border-warning-border bg-warning-bg text-warning'
                        : c.status === 'editing'
                        ? 'border-success-border bg-success-bg text-success'
                        : 'border-border bg-surface text-muted'
                    }`}
                  >
                    {c.readOnly ? 'Read-Only' : c.status === 'editing' ? 'Editing' : 'Viewing'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default CollaboratorsPresence;
