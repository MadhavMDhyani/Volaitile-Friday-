import { useState, useEffect, useCallback, useRef, useContext, useMemo } from 'react';
import axios from '../../config/axios';
import Button from '../../components/Button';
import MarkdownRenderer from '../../components/MarkdownRenderer';
import AiStructuredReviewTab from './ai/AiStructuredReviewTab';
import AiMultiFileTab from './ai/AiMultiFileTab';
import { useToast } from '../../context/useToast';
import { UserContext } from '../../context/user.context';
import { streamAiRequest } from '../../utils/aiStream';
import getErrorMessage from '../../utils/getErrorMessage';
import {
  detectMonacoLanguage,
  toAiAssistantLanguage,
} from '../../utils/editorLanguage';
import { formatShortcut } from '../../utils/platform';

const getChatHistoryKey = (projectId, userId) =>
  `vf_ai_history_${projectId || 'global'}_${userId || 'anon'}`;

const loadSavedHistory = (key) => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-30) : [];
  } catch {
    return [];
  }
};

const extractFirstCodeBlock = (text = '') => {
  const match = String(text || '').match(/```[\w+-]*\n([\s\S]*?)```/);
  return match ? match[1].trimEnd() : String(text || '').trim();
};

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
  onJumpToFileLine,
  onOpenMultiDiff,
  onAppliedMultiFileEdits,
}) => {
  const toast = useToast();
  const { user } = useContext(UserContext);
  const userId = user?._id ? String(user._id) : 'anon';

  const [mode, setMode] = useState('chat'); // 'chat' | 'generate' | 'review' | 'multi'
  const [selectedModel, setSelectedModel] = useState('auto');
  const [availableModels, setAvailableModels] = useState([]);
  const [copiedIndex, setCopiedIndex] = useState(null);

  // Selection / Context targeting
  const [useSelectionScope, setUseSelectionScope] = useState(true);
  const [includeFileContext, setIncludeFileContext] = useState(true);
  const [includeProjectContext, setIncludeProjectContext] = useState(true);
  const [attachedCode, setAttachedCode] = useState('');
  const lastActionIdRef = useRef(null);
  const [reviewTriggerCount, setReviewTriggerCount] = useState(0);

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

  // Chat Streaming State (scoped strictly by projectId + userId)
  const historyStorageKey = useMemo(
    () => getChatHistoryKey(projectId, userId),
    [projectId, userId]
  );
  const [chatHistoryState, setChatHistoryState] = useState(() => ({
    key: historyStorageKey,
    messages: loadSavedHistory(historyStorageKey),
  }));
  const chatMessages = useMemo(
    () =>
      chatHistoryState.key === historyStorageKey
        ? chatHistoryState.messages
        : loadSavedHistory(historyStorageKey),
    [chatHistoryState, historyStorageKey]
  );
  const setChatMessages = useCallback(
    (updater) => {
      setChatHistoryState((prev) => {
        const current =
          prev.key === historyStorageKey ? prev.messages : loadSavedHistory(historyStorageKey);
        const nextMessages = typeof updater === 'function' ? updater(current) : updater;
        return { key: historyStorageKey, messages: nextMessages };
      });
    },
    [historyStorageKey]
  );
  const [chatInput, setChatInput] = useState('');
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const chatAbortRef = useRef(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const persisted = chatMessages
        .filter((m) => !m.streaming)
        .slice(-30);
      localStorage.setItem(historyStorageKey, JSON.stringify(persisted));
    } catch {
      // ignore storage quota errors
    }
  }, [chatMessages, historyStorageKey]);

  // Generate Mode Streaming State
  const [prompt, setPrompt] = useState('');
  const [userLanguage, setUserLanguage] = useState(null);
  const [userFramework, setUserFramework] = useState(null);
  const language = userLanguage ?? defaultLanguage;
  const framework = userFramework ?? defaultFramework;
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] = useState(null);
  const [generateError, setGenerateError] = useState('');
  const generateAbortRef = useRef(null);

  const liveSelectedCode = selectionState?.selectedText || '';
  const effectiveSelection = liveSelectedCode || attachedCode;
  const hasSelection = Boolean(effectiveSelection.trim());

  // Abort active SSE streams on unmount
  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      generateAbortRef.current?.abort();
    };
  }, []);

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

  const stopChatStream = useCallback(() => {
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    setIsChatStreaming(false);
    setChatMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false, stopped: true } : m))
    );
  }, [setChatMessages]);

  const runChatStream = useCallback(
    async ({
      userText,
      action = 'chat',
      explicitCode = '',
      isRegenerate = false,
    }) => {
      const cleanPrompt = String(userText || '').trim();
      if (!cleanPrompt) return;

      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
      }
      const controller = new AbortController();
      chatAbortRef.current = controller;

      const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const aiMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const historySnapshot = chatMessages
        .filter((m) => !m.streaming && m.text)
        .slice(-8)
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          text: m.text,
        }));

      setChatMessages((prev) => {
        const base = isRegenerate ? prev.slice(0, -1) : prev;
        return [
          ...base,
          ...(isRegenerate
            ? []
            : [
                {
                  id: userMsgId,
                  role: 'user',
                  text: cleanPrompt,
                  action,
                  filePath: activeFile?.path || activeFile?.name || null,
                  createdAt: Date.now(),
                },
              ]),
          {
            id: aiMsgId,
            role: 'assistant',
            text: '',
            model: selectedModel,
            source: 'gemini',
            usedContextFiles: [],
            streaming: true,
            createdAt: Date.now(),
          },
        ];
      });

      setIsChatStreaming(true);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

      try {
        const targetSel =
          explicitCode ||
          (useSelectionScope && hasSelection ? effectiveSelection : '');

        const finalPayload = await streamAiRequest({
          path: '/ai/chat/stream',
          signal: controller.signal,
          body: {
            projectId: projectId || undefined,
            action,
            message: cleanPrompt,
            history: historySnapshot,
            activeFileId: activeFile?._id || undefined,
            activeFileContent: includeFileContext ? draftContent : '',
            selection: targetSel,
            language,
            framework,
            model: selectedModel,
            includeProjectContext: Boolean(projectId && includeProjectContext),
            saveToChat: false,
          },
          onMeta: (meta) => {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === aiMsgId
                  ? {
                      ...m,
                      model: meta.model || m.model,
                      source: meta.source || m.source,
                      usedContextFiles: meta.usedContextFiles || m.usedContextFiles,
                    }
                  : m
              )
            );
          },
          onToken: (_delta, accumulated) => {
            setChatMessages((prev) =>
              prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
            );
          },
        });

        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: finalPayload.text || m.text,
                  model: finalPayload.model || m.model,
                  source: finalPayload.source || m.source,
                  latencyMs: finalPayload.latencyMs,
                  usedContextFiles: finalPayload.usedContextFiles || m.usedContextFiles,
                  streaming: false,
                }
              : m
          )
        );
        return finalPayload;
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') {
          setChatMessages((prev) =>
            prev.map((m) => (m.id === aiMsgId ? { ...m, streaming: false, stopped: true } : m))
          );
          return;
        }
        const msg = getErrorMessage(err, 'Failed to stream AI response');
        toast.error(msg);
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? { ...m, streaming: false, error: msg, text: m.text || `Error: ${msg}` }
              : m
          )
        );
      } finally {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
        }
        setIsChatStreaming(false);
      }
    },
    [
      activeFile,
      chatMessages,
      draftContent,
      effectiveSelection,
      framework,
      hasSelection,
      includeFileContext,
      includeProjectContext,
      language,
      projectId,
      selectedModel,
      setChatMessages,
      toast,
      useSelectionScope,
    ]
  );

  const handleRegenerateLast = () => {
    if (isChatStreaming || chatMessages.length === 0) return;
    const lastUser = [...chatMessages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const lastMsg = chatMessages[chatMessages.length - 1];
    runChatStream({
      userText: lastUser.text,
      action: lastUser.action || 'chat',
      isRegenerate: lastMsg?.role === 'assistant',
    });
  };

  const buildProposedFixForDiff = useCallback(
    (aiText, targetRange) => {
      const extracted = extractFirstCodeBlock(aiText);
      if (!extracted) return null;

      const fileLines = String(draftContent || '').split('\n');
      const extractedLines = extracted.split('\n');

      const looksLikeWholeFile =
        (targetRange?.snippetStartLine === 1 &&
          targetRange?.snippetEndLine >= fileLines.length) ||
        extractedLines.length >= Math.max(8, Math.floor(fileLines.length * 0.65)) ||
        (/\b(class|interface|enum)\s+\w+/.test(extracted) && fileLines.length > 0 && /\b(class|interface|enum)\s+\w+/.test(draftContent));

      if (looksLikeWholeFile || !targetRange?.snippetStartLine || !draftContent) {
        return extracted;
      }

      const startIdx = Math.max(0, targetRange.snippetStartLine - 1);
      const deleteCount = Math.max(
        1,
        (targetRange.snippetEndLine || targetRange.snippetStartLine) - startIdx
      );
      const nextLines = [...fileLines];
      nextLines.splice(startIdx, deleteCount, ...extractedLines);
      return nextLines.join('\n');
    },
    [draftContent]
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

      if (externalAction.mode === 'review') {
        setMode('review');
        setReviewTriggerCount((c) => c + 1);
      } else if (externalAction.mode === 'generate') {
        setMode('generate');
        if (code.trim()) setIncludeFileContext(true);
      } else if (['explain', 'refactor', 'debug', 'unit-tests'].includes(externalAction.mode)) {
        setMode('chat');
        const labelMap = {
          explain: `Explain this ${language} code (${activeFile?.name || 'selection'})`,
          refactor: `Refactor this ${language} code cleanly (${activeFile?.name || 'selection'})`,
          debug: externalAction.errorMessage
            ? `Fix the error on line ${externalAction.lineNumber || 1} in ${
                activeFile?.name || 'this file'
              }: ${externalAction.errorMessage}`
            : `Find bugs and debug this ${language} code (${activeFile?.name || 'selection'})`,
          'unit-tests': `Generate unit tests for this ${language} code (${activeFile?.name || 'selection'})`,
        };
        const streamPromise = runChatStream({
          userText: labelMap[externalAction.mode],
          action: externalAction.mode,
          explicitCode: code,
        });
        if (externalAction.autoDiff && onRequestReplaceFile) {
          streamPromise.then((res) => {
            if (!res?.text) return;
            const proposed = buildProposedFixForDiff(res.text, {
              snippetStartLine: externalAction.snippetStartLine,
              snippetEndLine: externalAction.snippetEndLine,
            });
            if (proposed && proposed !== draftContent) {
              onRequestReplaceFile(proposed);
            }
          });
        }
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [
    activeFile?.name,
    buildProposedFixForDiff,
    draftContent,
    externalAction,
    language,
    onRequestReplaceFile,
    runChatStream,
  ]);

  // Handle Streamed Code Generation in Generate Tab
  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) {
      toast.error('Please enter a prompt to generate code');
      return;
    }

    if (generateAbortRef.current) {
      generateAbortRef.current.abort();
    }
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerating(true);
    setGenerateError('');
    setGeneratedResult({
      code: '',
      model: selectedModel,
      source: 'gemini',
      latencyMs: 0,
      usedContextFiles: [],
      streaming: true,
    });

    try {
      const finalPayload = await streamAiRequest({
        path: '/ai/assist/stream',
        signal: controller.signal,
        body: {
          projectId: projectId || undefined,
          action: 'generate',
          prompt: prompt.trim(),
          activeFileId: activeFile?._id || undefined,
          activeFileContent: includeFileContext ? draftContent : '',
          selection: hasSelection && (useSelectionScope || includeFileContext) ? effectiveSelection : '',
          language,
          framework,
          model: selectedModel,
          includeProjectContext: Boolean(projectId && includeProjectContext),
        },
        onMeta: (meta) => {
          setGeneratedResult((prev) =>
            prev
              ? {
                  ...prev,
                  model: meta.model || prev.model,
                  source: meta.source || prev.source,
                  usedContextFiles: meta.usedContextFiles || prev.usedContextFiles,
                }
              : prev
          );
        },
        onToken: (_delta, accumulated) => {
          setGeneratedResult((prev) => (prev ? { ...prev, code: accumulated } : prev));
        },
      });

      setGeneratedResult({
        code: finalPayload.text,
        source: finalPayload.source || 'gemini',
        model: finalPayload.model || selectedModel,
        latencyMs: finalPayload.latencyMs || 0,
        usedContextFiles: finalPayload.usedContextFiles || [],
        streaming: false,
      });
      toast.success('Code generated successfully');
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') {
        setGeneratedResult((prev) => (prev ? { ...prev, streaming: false } : prev));
        return;
      }
      console.error('AI code generation stream error:', err);
      const msg = getErrorMessage(err, 'Failed to generate code');
      setGenerateError(msg);
      toast.error(msg);
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
      }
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

  const handlePreviewFindingFix = (finding) => {
    if (!finding || !onRequestReplaceFile) return;
    if (finding.filePath && finding.filePath !== (activeFile?.path || activeFile?.name)) {
      onJumpToFileLine?.(finding.filePath, finding.startLine);
      toast.info(`Switched to ${finding.filePath} — click Preview Fix again once active.`);
      return;
    }

    const lines = String(draftContent || '').split('\n');
    const startIdx = Math.max(0, (finding.startLine || 1) - 1);
    const deleteCount = Math.max(1, (finding.endLine || finding.startLine || 1) - startIdx);
    const replacementLines = String(finding.suggestedCode || '').split('\n');
    const nextLines = [...lines];
    nextLines.splice(startIdx, deleteCount, ...replacementLines);
    onRequestReplaceFile(nextLines.join('\n'));
  };

  if (!isOpen) return null;

  return (
    <aside
      className="flex h-full w-full flex-col bg-surface text-text animate-fade-in overflow-hidden z-20"
      aria-label="Friday AI Code Assistant"
    >
      {/* Header */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3.5 bg-raised">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-primary/15 text-primary border border-primary/30">
            <i className="ri-sparkling-fill text-xs" />
          </div>
          <span className="font-mono text-xs font-medium text-text flex items-center gap-1.5">
            Friday AI
            <span className="text-xs font-sans text-accent rounded px-1.5 py-0.2 bg-accent/10 border border-accent/25">
              2.0
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="rounded-[6px] border border-border bg-raised px-2 py-1 font-mono text-xs text-text outline-none hover:border-border focus:border-accent transition-all max-w-[130px]"
            aria-label="Select AI Model"
          >
            <option value="auto" className="bg-bg text-text">
              Auto (Smart)
            </option>
            {availableModels.map((m) => (
              <option key={m.id} value={m.id} className="bg-bg text-text">
                {m.label} ({m.speed})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-text-muted hover:text-text hover:bg-raised transition-colors focus-ring cursor-pointer"
            title="Close AI Assistant"
            aria-label="Close AI Assistant"
          >
            <i className="ri-close-line text-base" />
          </button>
        </div>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="grid grid-cols-4 shrink-0 border-b border-border bg-raised p-1 gap-1">
        {[
          { id: 'chat', label: 'Chat', icon: 'ri-chat-ai-line', accent: 'text-primary' },
          { id: 'generate', label: 'Generate', icon: 'ri-flashlight-line', accent: 'text-primary' },
          { id: 'review', label: 'Review', icon: 'ri-shield-check-line', accent: 'text-accent' },
          { id: 'multi', label: 'Multi-File', icon: 'ri-git-branch-line', accent: 'text-accent' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`flex items-center justify-center gap-1 rounded-[6px] py-1.5 text-xs font-medium transition-all cursor-pointer ${
              mode === tab.id
                ? `bg-raised ${tab.accent} border border-border `
                : 'text-text-muted hover:text-text hover:bg-raised'
            }`}
          >
            <i className={`${tab.icon} text-xs`} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* ================= MODE: STREAMING PROJECT CHAT ================= */}
      {mode === 'chat' && (
        <div className="flex flex-1 flex-col min-h-0">
          {/* Quick Context & Actions Strip */}
          <div className="shrink-0 border-b border-border bg-raised px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <label className="flex items-center gap-1.5 text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeProjectContext}
                  onChange={(e) => setIncludeProjectContext(e.target.checked)}
                  className="accent-primary"
                />
                <span>Project Index RAG</span>
              </label>

              {chatMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopChatStream();
                    setChatMessages([]);
                  }}
                  className="text-text-faint hover:text-red-300 cursor-pointer"
                >
                  Clear Chat
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1 font-mono text-xs">
              {[
                { label: 'Explain', action: 'explain', text: `Explain ${hasSelection ? 'selected code' : activeFile?.name || 'current file'}` },
                { label: 'Refactor', action: 'refactor', text: `Refactor ${hasSelection ? 'selected code' : activeFile?.name || 'current file'} for clarity and safety` },
                { label: 'Debug', action: 'debug', text: `Debug potential issues in ${hasSelection ? 'selected code' : activeFile?.name || 'current file'}` },
                { label: 'Unit Tests', action: 'unit-tests', text: `Generate unit tests for ${hasSelection ? 'selected code' : activeFile?.name || 'current file'}` },
                { label: 'Architecture', action: 'ask-project', text: 'Explain the architecture of my project and how frontend communicates with backend.' },
              ].map((preset) => (
                <button
                  key={preset.action}
                  type="button"
                  disabled={isChatStreaming}
                  onClick={() =>
                    runChatStream({ userText: preset.text, action: preset.action })
                  }
                  className="rounded-md border border-border bg-raised px-2 py-0.5 text-text-secondary hover:border-primary/40 hover:text-text transition-colors cursor-pointer disabled:opacity-40"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 select-text">
            {chatMessages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center px-4 text-text-muted">
                <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-primary/25 bg-primary/10 text-primary mb-2.5">
                  <i className="ri-sparkling-2-line text-xl" />
                </div>
                <p className="text-xs font-medium text-text">Friday AI 2.0 Assistant</p>
                <p className="mt-1 text-xs text-text-muted leading-relaxed">
                  Ask about architecture, authentication, bugs, endpoints, or select code in Monaco and click an action above.
                </p>
              </div>
            ) : (
              chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-[6px] border p-3 text-xs space-y-2 ${
                    m.role === 'user'
                      ? 'border-border bg-raised ml-4'
                      : 'border-primary/20 bg-bg mr-1'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-xs text-text-muted">
                    <span className={m.role === 'user' ? 'text-text' : 'text-primary'}>
                      {m.role === 'user' ? 'You' : `Friday · ${m.model || 'auto'}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {m.latencyMs > 0 && <span>{m.latencyMs}ms</span>}
                      {m.role === 'assistant' && m.text && !m.streaming && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(m.text, m.id)}
                          className="text-text-muted hover:text-text cursor-pointer"
                          title="Copy entire response"
                        >
                          {copiedIndex === m.id ? 'Copied' : 'Copy'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Used Project Context Files */}
                  {m.role === 'assistant' &&
                    Array.isArray(m.usedContextFiles) &&
                    m.usedContextFiles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="font-mono text-xs text-text-faint uppercase">
                          Context:
                        </span>
                        {m.usedContextFiles.map((cf) => (
                          <button
                            key={`${m.id}-${cf.path}`}
                            type="button"
                            onClick={() => onJumpToFileLine?.(cf.path, cf.startLine || 1)}
                            className="rounded border border-border bg-raised px-1.5 py-0.2 font-mono text-xs text-accent hover:border-accent/50 cursor-pointer"
                            title="Open file at referenced line"
                          >
                            {cf.path}
                            {cf.startLine ? `:L${cf.startLine}-${cf.endLine}` : ''}
                          </button>
                        ))}
                      </div>
                    )}

                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap text-text-secondary leading-relaxed">
                      {m.text}
                    </p>
                  ) : (
                    <MarkdownRenderer
                      text={m.text}
                      isStreaming={Boolean(m.streaming)}
                      onInsertCode={onInsertCode}
                      onReplaceSelection={onReplaceSelection}
                      onPreviewDiff={onRequestReplaceFile}
                    />
                  )}
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer + Stop / Regenerate */}
          <div className="shrink-0 border-t border-border bg-raised p-2.5 space-y-2">
            {(isChatStreaming || chatMessages.length > 0) && (
              <div className="flex items-center justify-between text-xs font-mono">
                {isChatStreaming ? (
                  <button
                    type="button"
                    onClick={stopChatStream}
                    className="flex items-center gap-1 rounded-md border border-red-400/40 bg-red-500/15 px-2 py-0.5 text-red-300 hover:bg-red-500/25 cursor-pointer"
                  >
                    <i className="ri-stop-circle-line text-xs" />
                    Stop Generating
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRegenerateLast}
                    className="flex items-center gap-1 rounded-md border border-border bg-raised px-2 py-0.5 text-text-secondary hover:text-text cursor-pointer"
                  >
                    <i className="ri-refresh-line text-xs" />
                    Regenerate
                  </button>
                )}

                {hasSelection && (
                  <span className="text-accent truncate">
                    Using {effectiveSelection.split('\n').length} selected line(s)
                  </span>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = chatInput.trim();
                if (!val || isChatStreaming) return;
                setChatInput('');
                runChatStream({
                  userText: val,
                  action: projectId && includeProjectContext ? 'ask-project' : 'chat',
                });
              }}
              className="flex items-end gap-1.5"
            >
              <textarea
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    const val = chatInput.trim();
                    if (!val || isChatStreaming) return;
                    setChatInput('');
                    runChatStream({
                      userText: val,
                      action: projectId && includeProjectContext ? 'ask-project' : 'chat',
                    });
                  }
                }}
                rows={2}
                placeholder="Ask Friday about your project or active file..."
                className="flex-1 rounded-[6px] border border-border bg-bg px-3 py-2 text-xs text-text placeholder-white/30 outline-none focus:border-accent resize-none"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!chatInput.trim() || isChatStreaming}
                icon={<i className="ri-send-plane-2-fill text-sm" />}
                className="h-9 px-3 shrink-0"
                aria-label="Send AI prompt"
              />
            </form>
          </div>
        </div>
      )}

      {/* ================= OTHER MODES SCROLL BODY ================= */}
      {mode !== 'chat' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {/* ================= MODE: GENERATE ================= */}
          {mode === 'generate' && (
            <div className="space-y-3 animate-fade-in">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span className="font-medium text-text flex items-center gap-1.5">
                  <i className="ri-magic-line text-primary" />
                  Prompt for {activeFile?.name || 'current file'}
                </span>
                <span className="text-xs font-mono text-text-faint">
                  {formatShortcut('Ctrl+Enter')}
                </span>
              </div>

              {hasSelection && (
                <div className="flex items-center justify-between gap-2 rounded-[6px] border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs">
                  <span className="font-mono text-primary truncate">
                    Selection captured ({effectiveSelection.split('\n').length} lines)
                  </span>
                  {attachedCode && !liveSelectedCode && (
                    <button
                      type="button"
                      onClick={() => setAttachedCode('')}
                      className="text-text-muted hover:text-text shrink-0 cursor-pointer"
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
                className="w-full rounded-[6px] border border-border bg-bg p-3 font-sans text-xs text-text placeholder-white/25 outline-none focus:border-accent transition-all resize-none"
              />

              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeFileContext}
                    onChange={(e) => setIncludeFileContext(e.target.checked)}
                    className="rounded border-border bg-raised accent-primary"
                  />
                  <span>Include {hasSelection ? 'selected code' : 'current file'} as context</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeProjectContext}
                    onChange={(e) => setIncludeProjectContext(e.target.checked)}
                    className="rounded border-border bg-raised accent-accent"
                  />
                  <span>Include indexed project architecture context</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1">
                    Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setUserLanguage(e.target.value)}
                    className="w-full rounded-[6px] border border-border bg-raised p-1.5 font-mono text-xs text-text outline-none hover:border-border focus:border-accent"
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
                  <label className="block text-xs font-medium text-text-muted mb-1">
                    Framework
                  </label>
                  <select
                    value={framework}
                    onChange={(e) => setUserFramework(e.target.value)}
                    className="w-full rounded-[6px] border border-border bg-raised p-1.5 font-mono text-xs text-text outline-none hover:border-border focus:border-accent"
                  >
                    <option value="express" className="bg-bg">Express</option>
                    <option value="react" className="bg-bg">React</option>
                    <option value="node" className="bg-bg">Node.js Native</option>
                    <option value="none" className="bg-bg">Vanilla / None</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  className="flex-1 justify-center"
                  onClick={handleGenerate}
                  loading={isGenerating}
                  icon={<i className="ri-sparkling-line text-sm" />}
                >
                  {isGenerating ? 'Streaming...' : 'Generate Code'}
                </Button>
                {isGenerating && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => generateAbortRef.current?.abort()}
                    icon={<i className="ri-stop-circle-line text-sm text-red-300" />}
                  >
                    Stop
                  </Button>
                )}
              </div>

              {generateError && (
                <div className="rounded-[6px] border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  <i className="ri-error-warning-line mr-1.5" />
                  {generateError}
                </div>
              )}

              {generatedResult && (
                <div className="rounded-[6px] border border-border bg-bg overflow-hidden animate-fade-up">
                  <div className="flex items-center justify-between border-b border-border bg-raised px-3 py-2 text-xs font-mono">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          generatedResult.streaming ? 'bg-accent' : 'bg-primary'
                        }`}
                      />
                      <span className="text-text-secondary truncate">
                        {generatedResult.model}
                      </span>
                      {generatedResult.latencyMs > 0 && (
                        <>
                          <span className="text-text-faint">&middot;</span>
                          <span className="text-text-muted shrink-0">
                            {generatedResult.latencyMs}ms
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(extractFirstCodeBlock(generatedResult.code), 1)
                      }
                      className="px-2 py-0.5 rounded text-xs text-text-muted hover:text-text hover:bg-raised transition-colors shrink-0 cursor-pointer"
                    >
                      {copiedIndex === 1 ? 'Copied!' : 'Copy Code'}
                    </button>
                  </div>

                  <div className="p-3 max-h-72 overflow-y-auto text-xs select-text bg-bg">
                    <MarkdownRenderer
                      text={generatedResult.code}
                      isStreaming={Boolean(generatedResult.streaming)}
                    />
                  </div>

                  {!generatedResult.streaming && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border bg-raised p-2">
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => {
                          onInsertCode?.(extractFirstCodeBlock(generatedResult.code));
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
                        onClick={() => {
                          if (
                            onReplaceSelection?.(extractFirstCodeBlock(generatedResult.code))
                          ) {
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
                        onClick={() =>
                          onRequestReplaceFile?.(extractFirstCodeBlock(generatedResult.code))
                        }
                        icon={<i className="ri-git-compare-line text-xs" />}
                      >
                        Diff &amp; Replace File...
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================= MODE: STRUCTURED REVIEW ================= */}
          {mode === 'review' && (
            <AiStructuredReviewTab
              projectId={projectId}
              activeFile={activeFile}
              draftContent={draftContent}
              language={language}
              selectedModel={selectedModel}
              hasSelection={hasSelection}
              effectiveSelection={effectiveSelection}
              useSelectionScope={useSelectionScope}
              onSetUseSelectionScope={setUseSelectionScope}
              onJumpToFileLine={onJumpToFileLine}
              onPreviewFindingFix={handlePreviewFindingFix}
              externalTriggerCount={reviewTriggerCount}
            />
          )}

          {/* ================= MODE: MULTI-FILE AI ================= */}
          {mode === 'multi' && (
            <AiMultiFileTab
              projectId={projectId}
              activeFile={activeFile}
              draftContent={draftContent}
              selectedModel={selectedModel}
              onOpenDiffModal={onOpenMultiDiff}
              onAppliedEdits={onAppliedMultiFileEdits}
              onJumpToFileLine={onJumpToFileLine}
            />
          )}
        </div>
      )}

      {/* Footer Info */}
      <div className="shrink-0 border-t border-border bg-raised px-4 py-1.5 text-xs font-mono text-text-faint flex items-center justify-between">
        <span>
          <kbd className="rounded border border-border bg-raised px-1 text-xs text-text-muted">
            {formatShortcut('Ctrl+I')}
          </kbd>{' '}
          to toggle
        </span>
        <span className="flex items-center gap-1 text-primary/80">
          <i className="ri-lock-line text-xs" /> Explicit Diff Approval
        </span>
      </div>
    </aside>
  );
};

export default AiCodeAssistant;
