import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getFileIconInfo } from '../../../utils/editorLanguage';
import { formatShortcut } from '../../../utils/platform';

export const CommandPaletteModal = ({
  isOpen,
  onClose,
  commands = [],
  files = [],
  onSelectFile,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const inputRef = useRef(null);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [isOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const commandItems = commands.map((cmd) => ({
      type: 'command',
      id: `cmd:${cmd.id}`,
      label: cmd.label,
      category: cmd.category || 'IDE',
      shortcut: cmd.shortcut || '',
      icon: cmd.icon || 'ri-terminal-line',
      action: cmd.action,
    }));

    const fileItems = files.map((file) => {
      const { icon, colorClass } = getFileIconInfo(file.name || file.path);
      return {
        type: 'file',
        id: `file:${file._id}`,
        label: file.path || file.name,
        category: 'Open File',
        shortcut: file.language || '',
        icon,
        iconColor: colorClass,
        action: () => onSelectFile?.(file._id),
      };
    });

    const all = [...commandItems, ...fileItems];
    if (!q) return all;

    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [commands, files, onSelectFile, query]);

  const activeIndex = items.length > 0 ? Math.min(selectedIndex, items.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length ? (prev - 1 + items.length) % items.length : 0
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = items[activeIndex];
        if (chosen) {
          onClose();
          chosen.action?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activeIndex, isOpen, items, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim px-4 pt-16 sm:pt-24 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="IDE Command Palette"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-glass-border bg-raised/95 shadow-2xl backdrop-blur-xl animate-scale-in"
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <i className="ri-command-line text-sm text-primary" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command or search project files..."
            className="w-full bg-transparent font-mono text-xs text-white placeholder:text-text-muted outline-none"
          />
          <kbd className="rounded border border-white/[0.15] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center font-mono text-xs text-text-muted">
              No matching commands or files
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onClose();
                    item.action?.();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'bg-primary/15 text-white border border-primary/30'
                      : 'text-text-secondary hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <i
                      className={`${item.icon} text-sm shrink-0 ${
                        item.iconColor || (isSelected ? 'text-primary' : 'text-text-muted')
                      }`}
                    />
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-text-muted shrink-0">
                      {item.category}
                    </span>
                    <span className="truncate font-mono">{item.label}</span>
                  </div>
                  {item.shortcut && (
                    <kbd className="shrink-0 rounded border border-white/[0.12] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                      {item.type === 'command' ? formatShortcut(item.shortcut) : item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CommandPaletteModal;
