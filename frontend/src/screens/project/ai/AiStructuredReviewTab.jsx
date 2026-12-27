import { useState, useMemo } from 'react';
import axios from '../../../config/axios';
import Button from '../../../components/Button';
import { useToast } from '../../../context/useToast';
import getErrorMessage from '../../../utils/getErrorMessage';

const SEVERITIES = ['All', 'Critical', 'High', 'Medium', 'Low', 'Informational'];

const SEVERITY_STYLE = {
  Critical: 'border-red-500/45 bg-red-500/15 text-red-300',
  High: 'border-orange-500/45 bg-orange-500/15 text-orange-300',
  Medium: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  Low: 'border-accent/40 bg-accent/10 text-accent',
  Informational: 'border-white/20 bg-white/[0.06] text-text-secondary',
};

export const AiStructuredReviewTab = ({
  projectId,
  activeFile,
  draftContent = '',
  language = 'javascript',
  selectedModel = 'auto',
  hasSelection = false,
  effectiveSelection = '',
  useSelectionScope = true,
  onSetUseSelectionScope,
  onJumpToFileLine,
  onPreviewFindingFix,
  externalTriggerCount = 0,
}) => {
  const toast = useToast();
  const [scope, setScope] = useState(hasSelection && useSelectionScope ? 'selection' : 'file'); // 'selection' | 'file' | 'project'
  const [isReviewing, setIsReviewing] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [severityFilter, setSeverityFilter] = useState('All');
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  const activeScope = scope === 'selection' && !hasSelection ? 'file' : scope;

  const runStructuredReview = async (overrideScope) => {
    const targetScope = overrideScope || activeScope;
    const codePayload =
      targetScope === 'selection' && hasSelection ? effectiveSelection : draftContent;

    if (targetScope !== 'project' && !String(codePayload || '').trim()) {
      toast.error('Nothing to review. Select code or add content to the file.');
      return;
    }

    setIsReviewing(true);
    setError('');
    try {
      const res = await axios.post('/ai/review/structured', {
        projectId: projectId || undefined,
        scope: targetScope,
        code: targetScope === 'project' ? '' : String(codePayload || '').slice(0, 200000),
        fileId: activeFile?._id || undefined,
        filePath: activeFile?.path || activeFile?.name || 'untitled.js',
        language,
        model: selectedModel,
      });

      setReport(res.data);
      setDismissedIds(new Set());
      setExpandedIds(new Set());
      setSeverityFilter('All');
      toast.success(
        `Review complete: ${res.data?.findings?.length || 0} finding(s) verified`
      );
    } catch (err) {
      console.error('Structured code review error:', err);
      const msg = getErrorMessage(err, 'Failed to run structured code review');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsReviewing(false);
    }
  };

  // Trigger automatically when parent sends external review action
  const [lastTrigger, setLastTrigger] = useState(externalTriggerCount);
  if (externalTriggerCount !== lastTrigger) {
    setLastTrigger(externalTriggerCount);
    setTimeout(() => {
      runStructuredReview(hasSelection ? 'selection' : 'file');
    }, 0);
  }

  const visibleFindings = useMemo(() => {
    const list = report?.findings || [];
    return list.filter((f) => {
      if (dismissedIds.has(f.id)) return false;
      if (severityFilter !== 'All' && f.severity !== severityFilter) return false;
      return true;
    });
  }, [dismissedIds, report, severityFilter]);

  const groupedByFile = useMemo(() => {
    const map = new Map();
    for (const f of visibleFindings) {
      if (!map.has(f.filePath)) map.set(f.filePath, []);
      map.get(f.filePath).push(f);
    }
    return Array.from(map.entries());
  }, [visibleFindings]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDismiss = (id) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-3 animate-fade-in">
      {/* Target Scope Selector */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-mono text-text-secondary flex items-center gap-1.5">
            <i className="ri-shield-keyhole-line text-primary" />
            Review Scope
          </span>
          <span className="font-mono text-[10px] text-text-faint truncate max-w-[160px]">
            {activeScope === 'project'
              ? 'All indexed files'
              : activeFile?.name || 'Active file'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 font-mono text-[10px]">
          <button
            type="button"
            disabled={!hasSelection}
            onClick={() => {
              setScope('selection');
              onSetUseSelectionScope?.(true);
            }}
            className={`rounded-lg py-1.5 px-1.5 border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              activeScope === 'selection'
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white'
            }`}
          >
            Selection
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('file');
              onSetUseSelectionScope?.(false);
            }}
            className={`rounded-lg py-1.5 px-1.5 border transition-colors cursor-pointer ${
              activeScope === 'file'
                ? 'border-primary/50 bg-primary/15 text-primary'
                : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white'
            }`}
          >
            Current File
          </button>
          <button
            type="button"
            disabled={!projectId}
            onClick={() => setScope('project')}
            className={`rounded-lg py-1.5 px-1.5 border transition-colors cursor-pointer disabled:opacity-40 ${
              activeScope === 'project'
                ? 'border-primary/50 bg-primary/15 text-primary'
                : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white'
            }`}
          >
            Project-Wide
          </button>
        </div>

        <Button
          variant="primary"
          size="sm"
          className="w-full justify-center"
          onClick={() => runStructuredReview()}
          loading={isReviewing}
          icon={<i className="ri-search-eye-line text-sm" />}
        >
          {activeScope === 'project'
            ? 'Review Project Architecture & Code'
            : activeScope === 'selection'
            ? 'Analyze Selected Code'
            : 'Analyze Active File'}
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          <i className="ri-error-warning-line mr-1.5" />
          {error}
        </div>
      )}

      {report && (
        <div className="space-y-2.5 animate-fade-up">
          {/* Summary & Meta */}
          <div className="rounded-xl border border-white/[0.1] bg-bg p-3 text-xs space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                {report.model} · {report.latencyMs}ms
              </span>
              <span>{report.reviewedFiles?.length || 1} file(s)</span>
            </div>
            <p className="text-[11px] text-text-secondary leading-relaxed">
              {report.summary}
            </p>

            {/* Severity Filter Pills */}
            <div className="flex flex-wrap gap-1 pt-1">
              {SEVERITIES.map((sev) => {
                const count =
                  sev === 'All'
                    ? (report.findings || []).filter((f) => !dismissedIds.has(f.id)).length
                    : report.counts?.[sev] || 0;
                if (sev !== 'All' && count === 0) return null;
                return (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] cursor-pointer transition-colors ${
                      severityFilter === sev
                        ? 'border-accent/60 bg-accent/15 text-white'
                        : 'border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-white'
                    }`}
                  >
                    {sev} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* File-Grouped Findings */}
          {groupedByFile.length === 0 ? (
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-center text-xs text-text-secondary">
              <i className="ri-checkbox-circle-line text-primary text-lg block mb-1" />
              No matching issues in this filter.
            </div>
          ) : (
            groupedByFile.map(([filePath, items]) => (
              <div
                key={filePath}
                className="rounded-xl border border-white/[0.1] bg-bg/90 overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono text-[11px]">
                  <span className="truncate text-white" title={filePath}>
                    {filePath}
                  </span>
                  <span className="text-[10px] text-text-muted shrink-0">
                    {items.length} issue{items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {items.map((f) => {
                    const isExpanded = expandedIds.has(f.id);
                    const sevClass =
                      SEVERITY_STYLE[f.severity] || SEVERITY_STYLE.Informational;

                    return (
                      <div key={f.id} className="p-2.5 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded border px-1.5 py-0.2 font-mono text-[9px] uppercase ${sevClass}`}
                              >
                                {f.severity}
                              </span>
                              <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.2 font-mono text-[9px] text-text-muted">
                                {f.category}
                              </span>
                              <button
                                type="button"
                                onClick={() => onJumpToFileLine?.(f.filePath, f.startLine)}
                                className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.2 font-mono text-[9px] text-accent hover:bg-accent/20 cursor-pointer"
                                title="Click to jump directly to this line in Monaco"
                              >
                                L{f.startLine}
                                {f.endLine > f.startLine ? `-${f.endLine}` : ''}
                                {f.lineVerified ? ' ✓' : ''}
                              </button>
                            </div>
                            <p className="font-medium text-white text-[11px] leading-snug">
                              {f.title}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleExpand(f.id)}
                            className="rounded p-1 text-text-muted hover:text-white hover:bg-white/[0.06] cursor-pointer"
                            aria-label="Toggle finding details"
                          >
                            <i
                              className={
                                isExpanded ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'
                              }
                            />
                          </button>
                        </div>

                        <p className="text-[11px] text-text-muted leading-relaxed">
                          {f.description}
                        </p>

                        {isExpanded && (
                          <div className="space-y-2 border-t border-white/[0.06] pt-2 text-[11px]">
                            {f.technicalExplanation && (
                              <div>
                                <span className="font-mono text-[10px] uppercase text-text-faint block">
                                  Technical Risk
                                </span>
                                <p className="text-text-secondary leading-relaxed">
                                  {f.technicalExplanation}
                                </p>
                              </div>
                            )}

                            {f.recommendation && (
                              <div>
                                <span className="font-mono text-[10px] uppercase text-primary/80 block">
                                  Recommended Fix
                                </span>
                                <p className="text-text-secondary leading-relaxed">
                                  {f.recommendation}
                                </p>
                              </div>
                            )}

                            {f.originalSnippet && (
                              <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-2 font-mono text-[10px] text-red-200 overflow-x-auto">
                                <span className="text-[9px] uppercase text-red-400 block mb-0.5">
                                  Current (L{f.startLine}-{f.endLine})
                                </span>
                                <pre className="whitespace-pre-wrap">{f.originalSnippet}</pre>
                              </div>
                            )}

                            {f.suggestedCode && (
                              <div className="rounded-lg border border-primary/25 bg-primary/5 p-2 font-mono text-[10px] text-primary overflow-x-auto">
                                <span className="text-[9px] uppercase text-primary/80 block mb-0.5">
                                  Suggested Replacement
                                </span>
                                <pre className="whitespace-pre-wrap">{f.suggestedCode}</pre>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleDismiss(f.id)}
                            className="rounded-md border border-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-text-muted hover:text-white cursor-pointer"
                          >
                            Dismiss
                          </button>
                          {f.suggestedCode && (
                            <Button
                              variant="primary"
                              size="xs"
                              onClick={() => onPreviewFindingFix?.(f)}
                              icon={<i className="ri-git-compare-line text-xs" />}
                            >
                              Preview Fix
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default AiStructuredReviewTab;
