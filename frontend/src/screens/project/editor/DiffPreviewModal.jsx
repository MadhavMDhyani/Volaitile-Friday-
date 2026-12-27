import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import Modal from '../../../components/Modal';
import Button from '../../../components/Button';
import {
  ensureMonacoConfigured,
  VOLAITILE_THEME_NAME,
  monaco,
} from '../../../utils/monacoSetup';

ensureMonacoConfigured();

const computeSimpleHash = async (text = '') => {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(String(text ?? ''));
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return null;
};

const computeLineDiffStats = (orig = '', mod = '') => {
  const a = String(orig || '').split('\n');
  const b = String(mod || '').split('\n');
  const aSet = new Set(a);
  const bSet = new Set(b);
  let added = 0;
  let removed = 0;
  b.forEach((line) => {
    if (line && !aSet.has(line)) added += 1;
  });
  a.forEach((line) => {
    if (line && !bSet.has(line)) removed += 1;
  });
  return { added, removed };
};

export const DiffPreviewModal = ({
  isOpen,
  onClose,
  onConfirmApply,
  fileName,
  language,
  originalCode = '',
  modifiedCode = '',
  // Optional Multi-File Review props
  operations = null,
  activeOperationId = null,
  onSelectOperation,
  onUpdateOperationContent,
  onAcceptOperation,
  onRejectOperation,
  onAcceptAll,
  onRejectAll,
  liveContentByPath = null,
  onRefreshProposal,
  isApplying = false,
}) => {
  const containerRef = useRef(null);
  const diffEditorRef = useRef(null);
  const [renderSideBySide, setRenderSideBySide] = useState(true);
  const [hunkCount, setHunkCount] = useState(0);
  const [selectedHunkIdx, setSelectedHunkIdx] = useState(0);

  const isMultiMode = Array.isArray(operations) && operations.length > 0;
  const activeOp = useMemo(() => {
    if (!isMultiMode) return null;
    return operations.find((op) => op.id === activeOperationId) || operations[0];
  }, [activeOperationId, isMultiMode, operations]);

  const effectiveFileName = isMultiMode ? activeOp?.filePath : fileName;
  const effectiveLang = (isMultiMode ? activeOp?.language : language) || 'plaintext';
  const effectiveOrig = isMultiMode ? activeOp?.originalContent || '' : originalCode;
  const effectiveMod = isMultiMode ? activeOp?.proposedContent || '' : modifiedCode;

  const diffScopeKey = `${effectiveFileName || ''}:${activeOp?.id || ''}:${effectiveMod}`;
  const [hunkOverride, setHunkOverride] = useState({ key: diffScopeKey, code: effectiveMod });
  const workingCode = hunkOverride.key === diffScopeKey ? hunkOverride.code : effectiveMod;

  const [asyncHashConflict, setAsyncHashConflict] = useState({ key: '', conflict: false });

  // Detect concurrent edits made by local user or remote Yjs collaborators
  const liveText =
    liveContentByPath && effectiveFileName ? liveContentByPath[effectiveFileName] : undefined;
  const conflictScopeKey = `${diffScopeKey}:${typeof liveText === 'string' ? liveText : ''}`;

  useEffect(() => {
    let cancelled = false;
    if (!isOpen || typeof liveText !== 'string' || !activeOp?.baseHash) {
      return undefined;
    }

    computeSimpleHash(liveText).then((liveHash) => {
      if (!cancelled) {
        setAsyncHashConflict({
          key: conflictScopeKey,
          conflict: Boolean(liveHash && liveHash !== activeOp.baseHash),
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeOp?.baseHash, conflictScopeKey, isOpen, liveText]);

  const conflictDetected = useMemo(() => {
    if (!isOpen || typeof liveText !== 'string') return false;
    if (activeOp?.baseHash) {
      return asyncHashConflict.key === conflictScopeKey ? asyncHashConflict.conflict : false;
    }
    if (!isMultiMode) {
      return liveText !== originalCode;
    }
    return false;
  }, [
    activeOp?.baseHash,
    asyncHashConflict,
    conflictScopeKey,
    isMultiMode,
    isOpen,
    liveText,
    originalCode,
  ]);

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;

    const lang = effectiveLang || 'plaintext';
    const originalModel = monaco.editor.createModel(effectiveOrig, lang);
    const modifiedModel = monaco.editor.createModel(workingCode, lang);

    const diffEditor = monaco.editor.createDiffEditor(containerRef.current, {
      theme: VOLAITILE_THEME_NAME,
      readOnly: true,
      renderSideBySide,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 12,
      fontFamily: '"IBM Plex Mono", monospace',
      automaticLayout: true,
    });

    diffEditor.setModel({
      original: originalModel,
      modified: modifiedModel,
    });

    diffEditorRef.current = diffEditor;

    const updateHunkInfo = () => {
      const changes = diffEditor.getLineChanges?.() || [];
      setHunkCount(changes.length);
      setSelectedHunkIdx((idx) => Math.min(idx, Math.max(0, changes.length - 1)));
    };

    const diffDisp = diffEditor.onDidUpdateDiff?.(updateHunkInfo);
    setTimeout(updateHunkInfo, 60);

    return () => {
      diffEditorRef.current = null;
      diffDisp?.dispose?.();
      try {
        diffEditor.setModel(null);
      } catch {
        // Ignore if already detached
      }
      diffEditor.dispose();
      if (!originalModel.isDisposed()) originalModel.dispose();
      if (!modifiedModel.isDisposed()) modifiedModel.dispose();
    };
  }, [effectiveLang, effectiveOrig, isOpen, renderSideBySide, workingCode]);

  // Individual hunk control: builds accepted-only preview by reverting all OR keeping/reverting selected hunk
  const handleToggleHunk = useCallback(
    (hunkIndex, keepChange) => {
      const diffEditor = diffEditorRef.current;
      if (!diffEditor) return;
      const changes = diffEditor.getLineChanges?.() || [];
      const target = changes[hunkIndex];
      if (!target) return;

      const origLines = effectiveOrig.split('\n');
      const modLines = workingCode.split('\n');

      if (!keepChange) {
        // Revert just this hunk back to original lines
        const origStart = Math.max(0, target.originalStartLineNumber - 1);
        const origEnd =
          target.originalEndLineNumber > 0 ? target.originalEndLineNumber : origStart;
        const modStart = Math.max(0, target.modifiedStartLineNumber - 1);
        const modEnd =
          target.modifiedEndLineNumber > 0 ? target.modifiedEndLineNumber : modStart;

        const originalSlice =
          target.originalEndLineNumber > 0 ? origLines.slice(origStart, origEnd) : [];
        const deleteCount =
          target.modifiedEndLineNumber > 0 ? Math.max(0, modEnd - modStart) : 0;

        const insertAt =
          target.modifiedEndLineNumber === 0 ? Math.max(0, target.modifiedStartLineNumber) : modStart;

        const nextLines = [...modLines];
        nextLines.splice(insertAt, deleteCount, ...originalSlice);
        const updated = nextLines.join('\n');
        setHunkOverride({ key: diffScopeKey, code: updated });
        if (isMultiMode && activeOp) {
          onUpdateOperationContent?.(activeOp.id, updated);
        }
      }
    },
    [activeOp, diffScopeKey, effectiveOrig, isMultiMode, onUpdateOperationContent, workingCode]
  );

  const handleJumpToHunk = useCallback((idx) => {
    const diffEditor = diffEditorRef.current;
    const changes = diffEditor?.getLineChanges?.() || [];
    const target = changes[idx];
    if (!target) return;
    setSelectedHunkIdx(idx);
    const modEditor = diffEditor.getModifiedEditor?.();
    const line = Math.max(1, target.modifiedStartLineNumber || 1);
    modEditor?.revealLineInCenter?.(line);
  }, []);

  const stats = useMemo(
    () => computeLineDiffStats(effectiveOrig, workingCode),
    [effectiveOrig, workingCode]
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isMultiMode
          ? `Review AI Changes (${operations.length} file${operations.length === 1 ? '' : 's'})`
          : `Review Changes for ${effectiveFileName || 'File'}`
      }
      maxWidth="max-w-5xl"
    >
      <div className="space-y-3">
        {/* Multi-file operation selector strip */}
        {isMultiMode && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2">
            {operations.map((op) => {
              const isSelected = activeOp?.id === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onSelectOperation?.(op.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-accent/60 bg-accent/15 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white'
                  }`}
                >
                  <span
                    className={`rounded px-1 text-[9px] uppercase ${
                      op.type === 'create'
                        ? 'bg-primary/20 text-primary'
                        : op.type === 'delete'
                        ? 'bg-red-500/20 text-red-300'
                        : op.type === 'rename'
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-accent/20 text-accent'
                    }`}
                  >
                    {op.type}
                  </span>
                  <span className="truncate max-w-[160px]">{op.filePath}</span>
                  {op.decision === 'accepted' && (
                    <i className="ri-check-line text-primary text-xs" />
                  )}
                  {op.decision === 'rejected' && (
                    <i className="ri-close-line text-red-400 text-xs" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Conflict Warning Banner */}
        {conflictDetected && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <i className="ri-alert-line text-amber-300 text-sm shrink-0" />
              <span>
                <strong>Concurrent edit detected:</strong>{' '}
                <span className="font-mono">{effectiveFileName}</span> changed after this proposal was generated. Refresh before applying to avoid overwriting newer edits.
              </span>
            </div>
            {onRefreshProposal && (
              <Button variant="secondary" size="xs" onClick={onRefreshProposal}>
                Refresh Proposal
              </Button>
            )}
          </div>
        )}

        {/* Diff Controls Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-text-secondary">
          <div className="flex items-center gap-2 min-w-0">
            <i className="ri-git-compare-line text-accent text-sm shrink-0" />
            <span className="font-mono text-white truncate">{effectiveFileName}</span>
            {activeOp?.newPath && (
              <span className="font-mono text-amber-300 text-[11px]">
                &rarr; {activeOp.newPath}
              </span>
            )}
            <span className="font-mono text-[10px] text-primary">+{stats.added}</span>
            <span className="font-mono text-[10px] text-red-400">-{stats.removed}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Hunk navigation & individual hunk discard */}
            {hunkCount > 0 && activeOp?.type !== 'delete' && (
              <div className="flex items-center gap-1 rounded-lg border border-white/[0.1] bg-bg/80 px-2 py-0.5 font-mono text-[10px]">
                <span className="text-text-muted">
                  Hunk {selectedHunkIdx + 1}/{hunkCount}
                </span>
                <button
                  type="button"
                  onClick={() => handleJumpToHunk((selectedHunkIdx - 1 + hunkCount) % hunkCount)}
                  className="px-1 text-text-secondary hover:text-white cursor-pointer"
                  title="Previous hunk"
                >
                  &uarr;
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpToHunk((selectedHunkIdx + 1) % hunkCount)}
                  className="px-1 text-text-secondary hover:text-white cursor-pointer"
                  title="Next hunk"
                >
                  &darr;
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleHunk(selectedHunkIdx, false)}
                  className="ml-1 rounded bg-red-500/15 px-1.5 py-0.5 text-red-300 hover:bg-red-500/25 cursor-pointer"
                  title="Revert this specific hunk back to original"
                >
                  Revert Hunk
                </button>
              </div>
            )}

            {/* Side-by-Side / Inline Toggle */}
            <div className="flex items-center rounded-lg border border-white/[0.1] bg-bg/80 p-0.5 font-mono text-[10px]">
              <button
                type="button"
                onClick={() => setRenderSideBySide(true)}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  renderSideBySide ? 'bg-white/[0.12] text-white' : 'text-text-muted hover:text-white'
                }`}
              >
                Split
              </button>
              <button
                type="button"
                onClick={() => setRenderSideBySide(false)}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  !renderSideBySide ? 'bg-white/[0.12] text-white' : 'text-text-muted hover:text-white'
                }`}
              >
                Inline
              </button>
            </div>
          </div>
        </div>

        {/* Destructive delete notice */}
        {activeOp?.type === 'delete' ? (
          <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-red-500/30 bg-red-500/5 p-6 text-center">
            <i className="ri-delete-bin-line text-3xl text-red-400 mb-2" />
            <p className="text-sm font-medium text-white">
              Delete <span className="font-mono text-red-300">{activeOp.filePath}</span>?
            </p>
            <p className="mt-1 max-w-md text-xs text-text-muted">
              {activeOp.rationale || 'This file is marked for deletion in the proposed change set.'}
            </p>
          </div>
        ) : (
          <div
            ref={containerRef}
            className="h-[360px] sm:h-[420px] w-full overflow-hidden rounded-xl border border-white/[0.12] bg-bg"
          />
        )}

        {/* Footer Actions */}
        {isMultiMode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              {activeOp && (
                <>
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={isApplying}
                    onClick={() => onRejectOperation?.(activeOp.id)}
                    icon={<i className="ri-close-line text-xs text-red-400" />}
                  >
                    Reject File
                  </Button>
                  <Button
                    variant="primary"
                    size="xs"
                    disabled={isApplying || conflictDetected}
                    onClick={() => onAcceptOperation?.(activeOp.id, workingCode)}
                    icon={<i className="ri-check-line text-xs" />}
                  >
                    Accept File
                  </Button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onRejectAll} disabled={isApplying}>
                Reject All
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={isApplying}
                disabled={conflictDetected}
                onClick={onAcceptAll}
                icon={<i className="ri-check-double-line text-xs" />}
              >
                Apply All Accepted
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={conflictDetected}
              onClick={() => {
                onConfirmApply?.(workingCode);
                onClose?.();
              }}
              icon={<i className="ri-check-line text-xs" />}
            >
              Apply Replacement
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default DiffPreviewModal;
