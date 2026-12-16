import { useState, useRef, useEffect } from 'react';

const STATUS_META = {
  connected: {
    label: 'Live',
    dotClass: 'bg-primary shadow-[0_0_8px_rgba(51,188,101,0.75)]',
    badgeClass: 'border-primary/30 bg-primary/10 text-primary',
  },
  connecting: {
    label: 'Connecting...',
    dotClass: 'bg-accent animate-pulse',
    badgeClass: 'border-accent/30 bg-accent/10 text-accent',
  },
  reconnecting: {
    label: 'Reconnecting...',
    dotClass: 'bg-amber-400 animate-pulse',
    badgeClass: 'border-amber-400/35 bg-amber-400/10 text-amber-300',
  },
  disconnected: {
    label: 'Offline',
    dotClass: 'bg-red-400',
    badgeClass: 'border-red-400/30 bg-red-400/10 text-red-300',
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
      {/* Read-Only Mode Badge / Lock Button */}
      <button
        type="button"
        onClick={() => !serverReadOnly && onToggleReadOnly?.()}
        disabled={serverReadOnly}
        className={`flex h-6 items-center gap-1 rounded-lg border px-2 font-mono text-[10px] transition-colors focus-ring ${
          isReadOnly
            ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
            : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white hover:border-white/20'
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
        <i className={isReadOnly ? 'ri-lock-line text-[11px]' : 'ri-lock-unlock-line text-[11px]'} />
        {isReadOnly && <span>Read-Only</span>}
      </button>

      {/* Connection Status & Active Collaborators Pill */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex h-6 items-center gap-1.5 rounded-lg border px-2 font-mono text-[10px] transition-colors cursor-pointer focus-ring ${meta.badgeClass}`}
        title={`Collaboration: ${meta.label} • ${activeCount} connected`}
        aria-expanded={isOpen}
        aria-label={`Collaboration status ${meta.label}, ${activeCount} active users`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
        <span>{meta.label}</span>
        {activeCount > 0 && (
          <span className="border-l border-white/15 pl-1.5 text-white/90 tabular-nums">
            {activeCount}
          </span>
        )}
      </button>

      {/* Overlapping Collaborator Avatars */}
      {visibleAvatars.length > 0 && (
        <div className="flex items-center -space-x-1.5 pl-0.5" aria-label="Active collaborators">
          {visibleAvatars.map((c) => (
            <button
              key={c.clientId}
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              style={{
                borderColor: c.color,
                backgroundColor: `${c.color}26`,
                color: c.color,
              }}
              className="relative flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-mono font-medium ring-2 ring-surface transition-transform hover:z-10 hover:scale-110 cursor-pointer"
              title={`${c.name}${c.isSelf ? ' (You)' : ''} — ${
                c.readOnly ? 'Read-Only' : c.status === 'editing' ? 'Editing' : 'Viewing'
              }`}
            >
              {c.initials}
              {c.status === 'editing' && !c.readOnly && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface bg-primary"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
          {overflowCount > 0 && (
            <button
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/[0.08] text-[9px] font-mono text-white ring-2 ring-surface cursor-pointer"
              title={`${overflowCount} more collaborators`}
            >
              +{overflowCount}
            </button>
          )}
        </div>
      )}

      {/* Collaborator Presence Popover */}
      {isOpen && (
        <div className="absolute right-0 top-8 z-50 w-72 rounded-2xl border border-glass-border bg-raised/95 p-3 shadow-2xl backdrop-blur-xl animate-scale-in text-xs">
          <div className="mb-2.5 flex items-center justify-between border-b border-white/[0.08] pb-2">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
              <span className="font-mono text-[11px] font-medium text-white">
                Session: {meta.label}
              </span>
            </div>
            {collabStatus === 'disconnected' && onReconnect && (
              <button
                type="button"
                onClick={onReconnect}
                className="rounded-md border border-primary/40 bg-primary/15 px-2 py-0.5 font-mono text-[10px] text-primary hover:bg-primary/25 cursor-pointer"
              >
                Reconnect
              </button>
            )}
          </div>

          {collaborators.length === 0 ? (
            <p className="py-2 text-[11px] text-text-muted">
              No active editors in this file room.
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
              {collaborators.map((c) => (
                <li
                  key={c.clientId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={{
                        borderColor: c.color,
                        backgroundColor: `${c.color}24`,
                        color: c.color,
                      }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-medium"
                    >
                      {c.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] text-white">
                        {c.name}
                        {c.isSelf && (
                          <span className="ml-1 text-[10px] text-text-muted">(You)</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                      c.readOnly
                        ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                        : c.status === 'editing'
                        ? 'border-primary/35 bg-primary/15 text-primary'
                        : 'border-white/[0.1] bg-white/[0.04] text-text-muted'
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
