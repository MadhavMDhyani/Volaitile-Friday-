import { useState, useEffect, useCallback, useRef } from 'react';
import axios from '../../config/axios';
import Button from '../../components/Button';
import { useToast } from '../../context/useToast';
import getErrorMessage from '../../utils/getErrorMessage';
import {
  detectMonacoLanguage,
  toAiAssistantLanguage,
} from '../../utils/editorLanguage';
import { formatShortcut } from '../../utils/platform';

export const AiCodeAssistant = ({
  isOpen,
  onClose,
  activeFile,
  draftContent = '',
  projectId,
  selectionState,
  externalAction,
  onInsertCode,
  onReplaceSelection,
  onRequestReplaceFile,
}) => {
  const toast = useToast();
  const [mode, setMode] = useState('generate'); // 'generate' | 'review' | 'explain'
  const [selectedModel, setSelectedModel] = useState('auto');
  const [availableModels, setAvailableModels] = useState([]);
  const [copiedIndex, setCopiedIndex] = useState(null);

  // Selection / Context targeting
  const [useSelectionScope, setUseSelectionScope] = useState(true);
  const [includeFileContext, setIncludeFileContext] = useState(false);
  const [attachedCode, setAttachedCode] = useState('');
  const lastActionIdRef = useRef(null);

  const monacoLanguage = detectMonacoLanguage(
    activeFile?.path || activeFile?.name,
    activeFile?.language
  );
  const defaultLanguage = toAiAssistantLanguage(monacoLanguage);
  const fileName = (activeFile?.name || '').toLowerCase();
  const defaultFramework =
    fileName.includes('react') ||
    fileName.endsWith('.jsx') ||
    fileName.endsWith('.tsx')
      ? 'react'
      : 'express';

  // Generate Mode State
  const [prompt, setPrompt] = useState('');
  const [userLanguage, setUserLanguage] = useState(null);
  const [userFramework, setUserFramework] = useState(null);
  const language = userLanguage ?? defaultLanguage;
  const framework = userFramework ?? defaultFramework;

  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] = useState(null);
  const [generateError, setGenerateError] = useState('');

  // Review Mode State
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewResult, setReviewResult] = useState(null);
  const [reviewError, setReviewError] = useState('');

  // Explain Mode State
  const [isExplaining, setIsExplaining] = useState(false);
  const [explainResult, setExplainResult] = useState(null);
  const [explainError, setExplainError] = useState('');

  const liveSelectedCode = selectionState?.selectedText || '';
  const effectiveSelection = liveSelectedCode || attachedCode;
  const hasSelection = Boolean(effectiveSelection.trim());

  // Fetch available models from backend registry
  useEffect(() => {
    if (!isOpen) return;
    axios
      .get('/ai/models')
      .then((res) => {
        if (Array.isArray(res.data?.models)) {
          setAvailableModels(res.data.models);
        }
      })
      .catch((err) => {
        console.warn('Could not fetch AI models:', err.message);
      });
  }, [isOpen]);

  // Run Security Review
  const runReview = useCallback(
    async (explicitCode) => {
      const targetCode =
        explicitCode !== undefined
          ? explicitCode
          : useSelectionScope && hasSelection
          ? effectiveSelection
          : draftContent;

      const codeToReview = (targetCode || '').trim();
      if (!codeToReview) {
        toast.error('Nothing to review. Select code or add content to the file.');
        return;
      }

      setIsReviewing(true);
      setReviewError('');
      try {
        const res = await axios.post('/ai/review', {
          code: codeToReview.slice(0, 20000),
          language,
          framework,
          model: selectedModel,
        });

        setReviewResult({
          review: res.data.review,
          source: res.data.source || 'gemini',
          model: res.data.model || selectedModel,
          latencyMs: res.data.latencyMs || 0,
        });
        toast.success('Code analysis complete');
      } catch (err) {
        console.error('AI code review error:', err);
        const msg = getErrorMessage(err, 'Failed to review code');
        setReviewError(msg);
        toast.error(msg);
      } finally {
        setIsReviewing(false);
      }
    },
    [
      draftContent,
      effectiveSelection,
      framework,
      hasSelection,
      language,
      selectedModel,
      toast,
      useSelectionScope,
    ]
  );

  // Run Explain
  const runExplain = useCallback(
    async (explicitCode, isSelectionTarget) => {
      const targetingSelection =
        isSelectionTarget !== undefined
          ? isSelectionTarget
          : useSelectionScope && hasSelection;

      const targetCode =
        explicitCode !== undefined
          ? explicitCode
          : targetingSelection
          ? effectiveSelection
          : draftContent;

      const codeToExplain = (targetCode || '').trim();
      if (!codeToExplain) {
        toast.error('Nothing to explain. Select code or add content to the file.');
        return;
      }

      setIsExplaining(true);
      setExplainError('');
      try {
        const scopeLabel = targetingSelection
          ? `this selected ${language} snippet from ${activeFile?.name || 'file'}`
          : `this ${language} file (${activeFile?.name || 'file'})`;

        const message = `Please explain ${scopeLabel}:\n\n\`\`\`${language}\n${codeToExplain.slice(
          0,
          3500
        )}\n\`\`\`\nProvide an overview, key functions, security considerations, and architecture best practices.`;

        const payload = {
          message,
          model: selectedModel,
        };
        if (projectId) payload.projectId = projectId;

        const res = await axios.post('/ai/chat', payload);

        setExplainResult({
          reply: res.data.reply,
          source: res.data.source || 'gemini',
          model: res.data.model || selectedModel,
          latencyMs: res.data.latencyMs || 0,
        });
        toast.success('Explanation ready');
      } catch (err) {
        console.error('AI code explain error:', err);
        const msg = getErrorMessage(err, 'Failed to explain code');
        setExplainError(msg);
        toast.error(msg);
      } finally {
        setIsExplaining(false);
      }
    },
    [
      activeFile,
      draftContent,
      effectiveSelection,
      hasSelection,
      language,
      projectId,
      selectedModel,
      toast,
      useSelectionScope,
    ]
  );

  // React to context-menu / status-bar Friday AI triggers from Monaco
  useEffect(() => {
    if (!externalAction || externalAction.id === lastActionIdRef.current) return;
    lastActionIdRef.current = externalAction.id;

    const timer = setTimeout(() => {
      const code = externalAction.code || '';
      if (code.trim()) {
        setAttachedCode(code);
        setUseSelectionScope(true);
      }

      if (externalAction.mode === 'explain') {
        setMode('explain');
        runExplain(code || draftContent, Boolean(code.trim()));
      } else if (externalAction.mode === 'review') {
        setMode('review');
        runReview(code || draftContent);
      } else if (externalAction.mode === 'generate') {
        setMode('generate');
        if (code.trim()) {
          setIncludeFileContext(true);
        }
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [draftContent, externalAction, runExplain, runReview]);

  // Handle Generate Code
  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) {
      toast.error('Please enter a prompt to generate code');
      return;
    }

    setIsGenerating(true);
    setGenerateError('');
    try {
      let fullPrompt = prompt.trim();
      const contextSnippet =
        hasSelection && (useSelectionScope || includeFileContext)
          ? effectiveSelection
          : includeFileContext
          ? draftContent
          : '';

      if (contextSnippet.trim()) {
        const contextHeading = hasSelection
          ? `Selected code in ${activeFile?.name || 'current file'}`
          : `Current file (${activeFile?.name || 'current file'})`;
        fullPrompt = `${fullPrompt}\n\n${contextHeading}:\n\`\`\`${language}\n${contextSnippet.slice(
          0,
          12000
        )}\n\`\`\``;
      }

      const res = await axios.post('/ai/generate-code', {
        prompt: fullPrompt.slice(0, 20000),
        language,
        framework,
        model: selectedModel,
      });

      setGeneratedResult({
        code: res.data.code,
        source: res.data.source || 'gemini',
        model: res.data.model || selectedModel,
        latencyMs: res.data.latencyMs || 0,
      });
      toast.success('Code generated successfully');
    } catch (err) {
      console.error('AI code generation error:', err);
      const msg = getErrorMessage(err, 'Failed to generate code');
      setGenerateError(msg);
      toast.error(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const copyToClipboard = async (text, index = 0) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      toast.info('Copied to clipboard');
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      toast.error('Failed to copy to clipboard');
    }
  };

  if (!isOpen) return null;

  const renderScopeSelector = () => {
    if (!hasSelection) return null;
    const lineCount = effectiveSelection.split('\n').length;

    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-accent min-w-0">
          <i className="ri-cursor-line shrink-0" />
          <span className="truncate font-mono">
            Selection active ({lineCount} {lineCount === 1 ? 'line' : 'lines'})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setUseSelectionScope(true)}
            className={`rounded-md px-2 py-0.5 transition-colors ${
              useSelectionScope
                ? 'bg-accent text-bg font-medium'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            Selection
          </button>
          <button
            type="button"
            onClick={() => setUseSelectionScope(false)}
            className={`rounded-md px-2 py-0.5 transition-colors ${
              !useSelectionScope
                ? 'bg-white/15 text-white font-medium'
                : 'text-text-secondary hover:text-white'
            }`}
          >
            Full File
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      className="flex h-full w-full flex-col bg-surface text-white shadow-2xl animate-fade-in overflow-hidden z-20"
      aria-label="Friday AI Code Assistant"
    >
      {/* Header */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.08] px-3.5 bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/30">
            <i className="ri-sparkling-fill text-xs" />
          </div>
          <span className="font-mono text-xs font-medium text-white flex items-center gap-1.5">
            Friday AI
            <span className="text-[10px] font-sans text-text-secondary rounded px-1.5 py-0.2 bg-white/[0.05] border border-white/10">
              IDE
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-white outline-none hover:border-white/25 focus:border-accent transition-all max-w-[140px]"
            aria-label="Select AI Model"
          >
            <option value="auto" className="bg-bg text-white">
              Auto (Optimized)
            </option>
            {availableModels.map((m) => (
              <option key={m.id} value={m.id} className="bg-bg text-white">
                {m.label} ({m.speed})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:text-white hover:bg-white/[0.08] transition-colors focus-ring"
            title="Close AI Assistant"
            aria-label="Close AI Assistant"
          >
            <i className="ri-close-line text-base" />
          </button>
        </div>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex shrink-0 border-b border-white/[0.08] bg-white/[0.01] p-1 gap-1">
        <button
          type="button"
          onClick={() => setMode('generate')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
            mode === 'generate'
              ? 'bg-white/[0.1] text-primary border border-white/[0.12] shadow-sm'
              : 'text-text-muted hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <i className="ri-flashlight-line text-xs" />
          <span>Generate</span>
        </button>

        <button
          type="button"
          onClick={() => setMode('review')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
            mode === 'review'
              ? 'bg-white/[0.1] text-primary border border-white/[0.12] shadow-sm'
              : 'text-text-muted hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <i className="ri-shield-check-line text-xs" />
          <span>Security Review</span>
        </button>

        <button
          type="button"
          onClick={() => setMode('explain')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
            mode === 'explain'
              ? 'bg-white/[0.1] text-accent border border-white/[0.12] shadow-sm'
              : 'text-text-muted hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <i className="ri-question-line text-xs" />
          <span>Explain</span>
        </button>
      </div>

      {/* Mode Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ================= MODE: GENERATE ================= */}
        {mode === 'generate' && (
          <div className="space-y-3 animate-fade-in">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span className="font-medium text-white flex items-center gap-1.5">
                <i className="ri-magic-line text-primary" />
                Prompt for {activeFile?.name || 'current file'}
              </span>
              <span className="text-[11px] font-mono text-text-faint">
                {formatShortcut('Ctrl+Enter')}
              </span>
            </div>

            {hasSelection && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3 py-1.5 text-[11px]">
                <span className="font-mono text-primary truncate">
                  Selection captured ({effectiveSelection.split('\n').length} lines)
                </span>
                {attachedCode && !liveSelectedCode && (
                  <button
                    type="button"
                    onClick={() => setAttachedCode('')}
                    className="text-text-muted hover:text-white shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleGenerate();
                }
              }}
              placeholder="e.g. Refactor this function to handle retries cleanly, or generate a validation helper..."
              rows={4}
              className="w-full rounded-xl border border-white/[0.12] bg-bg p-3 font-sans text-xs text-white placeholder-white/25 outline-none focus:border-accent transition-all resize-none"
            />

            {/* Include context toggle */}
            <label className="flex items-center gap-2 text-[11px] text-text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeFileContext}
                onChange={(e) => setIncludeFileContext(e.target.checked)}
                className="rounded border-white/20 bg-white/5 accent-primary"
              />
              <span>
                Include {hasSelection ? 'selected code' : 'current file'} as context
              </span>
            </label>

            {/* Language & Framework Selectors */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-text-muted mb-1">
                  Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setUserLanguage(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-white/[0.04] p-1.5 font-mono text-xs text-white outline-none hover:border-white/20 focus:border-accent"
                >
                  <option value="javascript" className="bg-bg">JavaScript</option>
                  <option value="typescript" className="bg-bg">TypeScript</option>
                  <option value="python" className="bg-bg">Python</option>
                  <option value="java" className="bg-bg">Java</option>
                  <option value="html" className="bg-bg">HTML</option>
                  <option value="css" className="bg-bg">CSS / Tailwind</option>
                  <option value="sql" className="bg-bg">SQL</option>
                  <option value="json" className="bg-bg">JSON</option>
                  <option value="yaml" className="bg-bg">YAML</option>
                  <option value="xml" className="bg-bg">XML</option>
                  <option value="markdown" className="bg-bg">Markdown</option>
                  <option value="bash" className="bg-bg">Shell / Bash</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-text-muted mb-1">
                  Framework
                </label>
                <select
                  value={framework}
                  onChange={(e) => setUserFramework(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-white/[0.04] p-1.5 font-mono text-xs text-white outline-none hover:border-white/20 focus:border-accent"
                >
                  <option value="express" className="bg-bg">Express</option>
                  <option value="react" className="bg-bg">React</option>
                  <option value="node" className="bg-bg">Node.js Native</option>
                  <option value="none" className="bg-bg">Vanilla / None</option>
                </select>
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              className="w-full justify-center mt-1"
              onClick={handleGenerate}
              loading={isGenerating}
              icon={<i className="ri-sparkling-line text-sm" />}
            >
              Generate Code
            </Button>

            {generateError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                <i className="ri-error-warning-line mr-1.5" />
                {generateError}
              </div>
            )}

            {/* Generated Output Card */}
            {generatedResult && (
              <div className="rounded-xl border border-white/[0.12] bg-bg overflow-hidden shadow-tile animate-fade-up">
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] font-mono">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                    <span className="text-text-secondary truncate">
                      {generatedResult.model}
                    </span>
                    <span className="text-text-faint">·</span>
                    <span className="text-text-muted shrink-0">
                      {generatedResult.latencyMs}ms
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyToClipboard(generatedResult.code, 1)}
                    className="px-2 py-0.5 rounded text-[11px] text-text-muted hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
                    title="Copy Code"
                  >
                    {copiedIndex === 1 ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                <div className="p-3 max-h-60 overflow-y-auto font-mono text-[11px] text-white whitespace-pre-wrap leading-relaxed select-text bg-bg">
                  {generatedResult.code}
                </div>

                {/* Safe Insertion Actions */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-white/[0.08] bg-white/[0.02] p-2">
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => {
                      onInsertCode?.(generatedResult.code);
                      toast.success('Inserted code at cursor');
                    }}
                    icon={<i className="ri-cursor-line text-xs" />}
                  >
                    Insert at Cursor
                  </Button>

                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={!selectionState?.hasSelection}
                    title={
                      selectionState?.hasSelection
                        ? 'Replace only the currently selected code'
                        : 'Select code in the editor to replace selection'
                    }
                    onClick={() => {
                      if (onReplaceSelection?.(generatedResult.code)) {
                        toast.success('Replaced selected code');
                      }
                    }}
                    icon={<i className="ri-scissors-cut-line text-xs" />}
                  >
                    Replace Selection
                  </Button>

                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => onRequestReplaceFile?.(generatedResult.code)}
                    icon={<i className="ri-git-compare-line text-xs" />}
                    title="Review diff before replacing the entire file"
                  >
                    Diff &amp; Replace File...
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= MODE: SECURITY REVIEW ================= */}
        {mode === 'review' && (
          <div className="space-y-3.5 animate-fade-in">
            <div className="rounded-xl border border-white/[0.1] bg-white/[0.03] p-3 text-xs leading-relaxed text-text-muted">
              <div className="flex items-center gap-2 text-white font-medium mb-1">
                <i className="ri-shield-keyhole-line text-primary" />
                Target:{' '}
                <span className="font-mono text-primary truncate">
                  {useSelectionScope && hasSelection
                    ? `Selection in ${activeFile?.name || 'file'}`
                    : activeFile?.name || 'Current file'}
                </span>
              </div>
              Runs static code audit for OWASP vulnerabilities, injection risks, memory leaks, and async bug patterns.
            </div>

            {renderScopeSelector()}

            <Button
              variant="primary"
              size="sm"
              className="w-full justify-center"
              onClick={() => runReview()}
              loading={isReviewing}
              icon={<i className="ri-search-eye-line text-sm" />}
            >
              {useSelectionScope && hasSelection
                ? 'Analyze Selected Code'
                : 'Analyze Active File'}
            </Button>

            {reviewError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                <i className="ri-error-warning-line mr-1.5" />
                {reviewError}
              </div>
            )}

            {reviewResult && (
              <div className="rounded-xl border border-white/[0.12] bg-bg overflow-hidden shadow-tile animate-fade-up">
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] font-mono">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    <span className="text-text-secondary">{reviewResult.model}</span>
                    <span className="text-text-faint">·</span>
                    <span className="text-text-muted">{reviewResult.latencyMs}ms</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyToClipboard(reviewResult.review, 2)}
                    className="px-2 py-0.5 rounded text-[11px] text-text-muted hover:text-white hover:bg-white/[0.08]"
                  >
                    {copiedIndex === 2 ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                <div className="p-3.5 max-h-80 overflow-y-auto text-xs text-white leading-relaxed whitespace-pre-wrap select-text bg-bg font-mono">
                  {reviewResult.review}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= MODE: EXPLAIN ================= */}
        {mode === 'explain' && (
          <div className="space-y-3.5 animate-fade-in">
            <div className="rounded-xl border border-white/[0.1] bg-white/[0.03] p-3 text-xs leading-relaxed text-text-muted">
              <div className="flex items-center gap-2 text-white font-medium mb-1">
                <i className="ri-lightbulb-line text-accent" />
                Code Intelligence &amp; Documentation
              </div>
              Explains code behavior, architecture choices, time complexity, and edge cases.
            </div>

            {renderScopeSelector()}

            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-center"
              onClick={() => runExplain()}
              loading={isExplaining}
              icon={<i className="ri-question-answer-line text-sm" />}
            >
              {useSelectionScope && hasSelection
                ? 'Explain Selected Code'
                : 'Explain File Content'}
            </Button>

            {explainError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                <i className="ri-error-warning-line mr-1.5" />
                {explainError}
              </div>
            )}

            {explainResult && (
              <div className="rounded-xl border border-white/[0.12] bg-bg overflow-hidden shadow-tile animate-fade-up">
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] font-mono">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    <span className="text-text-secondary">{explainResult.model}</span>
                    <span className="text-text-faint">·</span>
                    <span className="text-text-muted">{explainResult.latencyMs}ms</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyToClipboard(explainResult.reply, 3)}
                    className="px-2 py-0.5 rounded text-[11px] text-text-muted hover:text-white hover:bg-white/[0.08]"
                  >
                    {copiedIndex === 3 ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                <div className="p-3.5 max-h-80 overflow-y-auto text-xs text-white leading-relaxed whitespace-pre-wrap select-text bg-bg font-sans">
                  {explainResult.reply}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="shrink-0 border-t border-white/[0.08] bg-white/[0.02] px-4 py-2 text-[10px] font-mono text-text-faint flex items-center justify-between">
        <span>
          <kbd className="rounded border border-white/20 bg-white/10 px-1 text-[9px] text-text-muted">
            {formatShortcut('Ctrl+I')}
          </kbd>{' '}
          to toggle
        </span>
        <span className="flex items-center gap-1 text-primary/80">
          <i className="ri-lock-line text-[10px]" /> Safe Edits
        </span>
      </div>
    </aside>
  );
};

export default AiCodeAssistant;
