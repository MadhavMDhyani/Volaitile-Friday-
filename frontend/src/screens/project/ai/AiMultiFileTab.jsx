import { useState, useMemo } from 'react';
import axios from '../../../config/axios';
import Button from '../../../components/Button';
import { useToast } from '../../../context/useToast';
import getErrorMessage from '../../../utils/getErrorMessage';

export const AiMultiFileTab = ({
  projectId,
  activeFile,
  draftContent = '',
  selectedModel = 'auto',
  onOpenDiffModal,
  onAppliedEdits,
  onJumpToFileLine,
}) => {
  const toast = useToast();
  const [instruction, setInstruction] = useState('');
  const [isPlanning, setIsPlanning] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [planError, setPlanError] = useState('');
  const [plan, setPlan] = useState(null); // { summary, operations, usedContextFiles, model, latencyMs }
  const [deleteConfirmedIds, setDeleteConfirmedIds] = useState(() => new Set());
  const [applyReport, setApplyReport] = useState(null);

  const handleGeneratePlan = async (e) => {
    if (e) e.preventDefault();
    const clean = instruction.trim();
    if (!clean || clean.length < 3) {
      toast.error('Describe the multi-file feature or refactor to plan.');
      return;
    }
    if (!projectId) {
      toast.error('Multi-file planning requires an active project workspace.');
      return;
    }

    setIsPlanning(true);
    setPlanError('');
    setApplyReport(null);
    setDeleteConfirmedIds(new Set());

    try {
      const res = await axios.post('/ai/plan-edits', {
        projectId,
        instruction: clean,
        activeFileId: activeFile?._id || undefined,
        activeFileContent: draftContent || undefined,
        model: selectedModel,
      });

      const opsWithState = (res.data?.operations || []).map((op) => ({
        ...op,
        decision: 'pending', // 'pending' | 'accepted' | 'rejected'
      }));

      setPlan({
        ...res.data,
        operations: opsWithState,
      });

      if (opsWithState.length === 0) {
        toast.info('No file changes needed for this request.');
      } else {
        toast.success(`Prepared ${opsWithState.length} file change proposal(s)`);
      }
    } catch (err) {
      console.error('Multi-file AI plan error:', err);
      const msg = getErrorMessage(err, 'Failed to generate multi-file plan');
      setPlanError(msg);
      toast.error(msg);
    } finally {
      setIsPlanning(false);
    }
  };

  const updateOperation = (opId, patch) => {
    setPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        operations: prev.operations.map((op) =>
          op.id === opId ? { ...op, ...patch } : op
        ),
      };
    });
  };

  const handleDecision = (opId, decision, updatedCode) => {
    updateOperation(opId, {
      decision,
      ...(updatedCode !== undefined ? { proposedContent: updatedCode } : {}),
    });
  };

  const acceptedOps = useMemo(() => {
    if (!plan?.operations) return [];
    return plan.operations.filter((op) => op.decision === 'accepted');
  }, [plan]);

  const unconfirmedDestructive = useMemo(() => {
    return acceptedOps.filter(
      (op) => (op.type === 'delete' || op.type === 'rename') && !deleteConfirmedIds.has(op.id)
    );
  }, [acceptedOps, deleteConfirmedIds]);

  const toggleDestructiveConfirm = (opId) => {
    setDeleteConfirmedIds((prev) => {
      const next = new Set(prev);
      if (next.has(opId)) next.delete(opId);
      else next.add(opId);
      return next;
    });
  };

  const handleApplyAccepted = async (overrideOps = null) => {
    const opsToApply = overrideOps || acceptedOps;
    if (!projectId || opsToApply.length === 0) {
      toast.error('Accept at least one file change before applying.');
      return;
    }

    const needsConfirm = opsToApply.some(
      (op) => (op.type === 'delete' || op.type === 'rename') && !deleteConfirmedIds.has(op.id)
    );
    if (needsConfirm && !overrideOps) {
      toast.error('Please explicitly check the confirmation box for delete/rename actions.');
      return;
    }

    setIsApplying(true);
    try {
      const payloadOps = opsToApply.map((op) => ({
        id: op.id,
        type: op.type,
        fileId: op.fileId,
        filePath: op.filePath,
        ...(op.newPath ? { newPath: op.newPath } : {}),
        baseHash: op.baseHash,
        proposedContent: op.proposedContent,
      }));

      const res = await axios.post('/ai/apply-edits', {
        projectId,
        operations: payloadOps,
      });

      onAppliedEdits?.(res.data);
      setApplyReport(res.data);
      toast.success(
        `Applied ${res.data?.results?.length || opsToApply.length} file operation(s)`
      );
      setPlan((prev) =>
        prev
          ? {
              ...prev,
              operations: prev.operations.map((op) =>
                opsToApply.some((a) => a.id === op.id)
                  ? { ...op, decision: 'applied' }
                  : op
              ),
            }
          : prev
      );
    } catch (err) {
      console.error('Apply multi-file edits error:', err);
      const conflictData = err.response?.data;
      if (err.response?.status === 409 && conflictData?.hasConflicts) {
        setApplyReport(conflictData);
        toast.error('Concurrent modification detected! Refresh proposals before applying.');
      } else {
        setApplyReport(conflictData || { error: getErrorMessage(err, 'Failed to apply edits') });
        toast.error(getErrorMessage(err, 'Failed to apply multi-file changes'));
      }
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-3 animate-fade-in">
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-xs leading-relaxed text-text-muted">
        <div className="flex items-center gap-1.5 font-medium text-white mb-1">
          <i className="ri-git-branch-line text-accent" />
          Safe Multi-File Planning
        </div>
        Friday analyzes your workspace architecture, proposes diffs per file, and never writes changes until you review and accept them.
      </div>

      <form onSubmit={handleGeneratePlan} className="space-y-2.5">
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="e.g. Add input validation middleware in backend and connect the API error handling in frontend..."
          rows={4}
          className="w-full rounded-xl border border-white/[0.12] bg-bg p-3 font-sans text-xs text-white placeholder-white/25 outline-none focus:border-accent transition-all resize-none"
        />

        <Button
          type="submit"
          variant="primary"
          size="sm"
          className="w-full justify-center"
          loading={isPlanning}
          disabled={!projectId}
          icon={<i className="ri-flow-chart text-sm" />}
        >
          Plan Multi-File Changes
        </Button>
      </form>

      {planError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          <i className="ri-error-warning-line mr-1.5" />
          {planError}
        </div>
      )}

      {plan && (
        <div className="space-y-3 animate-fade-up">
          {/* Context Chips */}
          {Array.isArray(plan.usedContextFiles) && plan.usedContextFiles.length > 0 && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5 space-y-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-text-faint block">
                Context Analyzed ({plan.usedContextFiles.length} files)
              </span>
              <div className="flex flex-wrap gap-1">
                {plan.usedContextFiles.map((cf) => (
                  <button
                    key={`${cf.fileId}-${cf.path}`}
                    type="button"
                    onClick={() => onJumpToFileLine?.(cf.path, cf.startLine || 1)}
                    className="rounded-md border border-white/[0.1] bg-bg px-2 py-0.5 font-mono text-[10px] text-text-secondary hover:border-accent/50 hover:text-white cursor-pointer"
                  >
                    {cf.path}
                    {cf.startLine ? `:L${cf.startLine}-${cf.endLine}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Plan Summary */}
          <div className="rounded-xl border border-white/[0.1] bg-bg p-3 text-xs space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                {plan.model} · {plan.latencyMs}ms
              </span>
              <span>{plan.operations.length} proposal(s)</span>
            </div>
            <p className="text-[11px] text-text-secondary leading-relaxed">{plan.summary}</p>
          </div>

          {/* Proposed File Operations */}
          {plan.operations.length > 0 && (
            <div className="space-y-2">
              {plan.operations.map((op) => {
                const isDestructive = op.type === 'delete' || op.type === 'rename';
                return (
                  <div
                    key={op.id}
                    className="rounded-xl border border-white/[0.1] bg-bg p-2.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`rounded px-1.5 py-0.2 font-mono text-[9px] uppercase shrink-0 ${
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
                        <span className="font-mono text-[11px] text-white truncate">
                          {op.filePath}
                          {op.newPath ? ` → ${op.newPath}` : ''}
                        </span>
                      </div>

                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          op.decision === 'accepted'
                            ? 'text-primary'
                            : op.decision === 'applied'
                            ? 'text-accent'
                            : op.decision === 'rejected'
                            ? 'text-red-400'
                            : 'text-text-muted'
                        }`}
                      >
                        {op.decision}
                      </span>
                    </div>

                    {op.rationale && (
                      <p className="text-[11px] text-text-muted">{op.rationale}</p>
                    )}

                    {isDestructive && op.decision === 'accepted' && (
                      <label className="flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={deleteConfirmedIds.has(op.id)}
                          onChange={() => toggleDestructiveConfirm(op.id)}
                          className="accent-amber-400"
                        />
                        <span>Confirm {op.type} operation on {op.filePath}</span>
                      </label>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          onOpenDiffModal?.({
                            operations: plan.operations,
                            activeOperationId: op.id,
                            onSelectOperation: (id) =>
                              onOpenDiffModal?.({
                                operations: plan.operations,
                                activeOperationId: id,
                                onSelectOperation: () => {},
                                onUpdateOperationContent: (targetId, code) =>
                                  updateOperation(targetId, { proposedContent: code }),
                                onAcceptOperation: (targetId, code) =>
                                  handleDecision(targetId, 'accepted', code),
                                onRejectOperation: (targetId) =>
                                  handleDecision(targetId, 'rejected'),
                                onAcceptAll: () => handleApplyAccepted(),
                                onRejectAll: () => setPlan(null),
                              }),
                            onUpdateOperationContent: (targetId, code) =>
                              updateOperation(targetId, { proposedContent: code }),
                            onAcceptOperation: (targetId, code) =>
                              handleDecision(targetId, 'accepted', code),
                            onRejectOperation: (targetId) =>
                              handleDecision(targetId, 'rejected'),
                            onAcceptAll: () => handleApplyAccepted(),
                            onRejectAll: () => setPlan(null),
                          })
                        }
                        icon={<i className="ri-git-compare-line text-xs" />}
                      >
                        Review Diff
                      </Button>

                      <button
                        type="button"
                        onClick={() => handleDecision(op.id, 'rejected')}
                        className="rounded-lg border border-white/[0.1] px-2 py-1 font-mono text-[10px] text-text-muted hover:text-red-300 cursor-pointer"
                      >
                        Reject
                      </button>

                      <Button
                        variant={op.decision === 'accepted' ? 'secondary' : 'primary'}
                        size="xs"
                        onClick={() => handleDecision(op.id, 'accepted')}
                        icon={<i className="ri-check-line text-xs" />}
                      >
                        {op.decision === 'accepted' ? 'Accepted' : 'Accept'}
                      </Button>
                    </div>
                  </div>
                );
              })}

              {/* Batch Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-white/[0.02] p-2.5">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setPlan((prev) =>
                        prev
                          ? {
                              ...prev,
                              operations: prev.operations.map((op) => ({
                                ...op,
                                decision: op.decision === 'applied' ? 'applied' : 'rejected',
                              })),
                            }
                          : prev
                      )
                    }
                  >
                    Reject All
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() =>
                      setPlan((prev) =>
                        prev
                          ? {
                              ...prev,
                              operations: prev.operations.map((op) => ({
                                ...op,
                                decision: op.decision === 'applied' ? 'applied' : 'accepted',
                              })),
                            }
                          : prev
                      )
                    }
                  >
                    Accept All
                  </Button>
                </div>

                <Button
                  variant="primary"
                  size="xs"
                  loading={isApplying}
                  disabled={acceptedOps.length === 0 || unconfirmedDestructive.length > 0}
                  onClick={() => handleApplyAccepted()}
                  icon={<i className="ri-check-double-line text-xs" />}
                >
                  Apply ({acceptedOps.length})
                </Button>
              </div>
            </div>
          )}

          {/* Conflict / Partial Failure Status */}
          {applyReport?.conflicts?.length > 0 && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs text-amber-200 space-y-1.5">
              <div className="font-medium flex items-center gap-1.5">
                <i className="ri-alert-line" />
                Concurrent Modifications Detected
              </div>
              {applyReport.conflicts.map((c) => (
                <p key={c.id} className="text-[11px] font-mono">
                  • {c.filePath}: {c.reason}
                </p>
              ))}
              <Button variant="secondary" size="xs" onClick={handleGeneratePlan}>
                Regenerate Proposal
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AiMultiFileTab;
