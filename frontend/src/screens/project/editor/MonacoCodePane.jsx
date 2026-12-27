import { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import Editor from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import {
  ensureMonacoConfigured,
  VOLAITILE_THEME_NAME,
  monaco,
  formatWithPrettier,
  validateJavaSyntax,
  registerFridayQuickFixTarget,
  unregisterFridayQuickFixTarget,
} from '../../../utils/monacoSetup';

// Configure Monaco workers, theme, Emmet, live templates, formatters, and quick fix once eagerly
ensureMonacoConfigured();

const PRETTIER_LANGUAGES = new Set([
  'java',
  'javascript',
  'typescript',
  'html',
  'css',
  'scss',
  'less',
  'json',
]);

const JAVA_DEBOUNCE_MS = 500;
const JAVA_MARKER_OWNER = 'java-syntax';

const EditorLoadingSkeleton = () => (
  <div className="flex h-full w-full flex-col gap-2.5 bg-bg p-4 font-mono text-xs">
    <div className="h-3.5 w-48 rounded bg-raised skeleton-shimmer" />
    <div className="h-3.5 w-72 rounded bg-raised skeleton-shimmer" />
    <div className="h-3.5 w-60 rounded bg-raised skeleton-shimmer" />
    <div className="h-3.5 w-80 rounded bg-raised skeleton-shimmer" />
    <div className="h-3.5 w-52 rounded bg-raised skeleton-shimmer" />
  </div>
);

const truncateInlineMessage = (message = '') => {
  const clean = String(message || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 72) return clean;
  return `${clean.slice(0, 69)}...`;
};

export const MonacoCodePane = ({
  fileId,
  modelUriPath,
  value,
  language,
  settings,
  yText = null,
  awareness = null,
  isCollabSynced = false,
  isReadOnly = false,
  onChange,
  onLocalTyping,
  onCursorChange,
  onMarkersChange,
  onAskFridayAction,
  onFormatResult,
  onEditorApiReady,
}) => {
  const editorRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);
  const bindingRef = useRef(null);
  const applyingYjsRef = useRef(false);
  const disposablesRef = useRef([]);
  const decorationsRef = useRef(null);
  const registeredQuickFixUriRef = useRef('');
  const javaValidationTimerRef = useRef(null);
  const javaValidationSeqRef = useRef(0);

  const settingsRef = useRef(settings);
  const isReadOnlyRef = useRef(isReadOnly);

  useEffect(() => {
    settingsRef.current = settings;
    isReadOnlyRef.current = isReadOnly;
  }, [settings, isReadOnly]);

  const callbacksRef = useRef({
    onCursorChange,
    onMarkersChange,
    onAskFridayAction,
    onFormatResult,
    onLocalTyping,
    onEditorApiReady,
  });

  useEffect(() => {
    callbacksRef.current = {
      onCursorChange,
      onMarkersChange,
      onAskFridayAction,
      onFormatResult,
      onLocalTyping,
      onEditorApiReady,
    };
  }, [
    onCursorChange,
    onMarkersChange,
    onAskFridayAction,
    onFormatResult,
    onLocalTyping,
    onEditorApiReady,
  ]);

  const syncInlineErrorDecorations = useCallback((editor) => {
    if (!editor || !decorationsRef.current) return;
    const model = editor.getModel();
    if (!model || model.isDisposed() || settingsRef.current?.inlineErrors === false) {
      decorationsRef.current.set([]);
      return;
    }

    const markers = monaco.editor.getModelMarkers({ resource: model.uri });
    const perLineMarker = new Map();

    for (const marker of markers) {
      if (marker.severity < monaco.MarkerSeverity.Warning) continue;
      const line = marker.startLineNumber;
      const existing = perLineMarker.get(line);
      if (!existing || marker.severity > existing.severity) {
        perLineMarker.set(line, marker);
      }
    }

    const lineCount = model.getLineCount();
    const decorations = [];
    for (const [line, marker] of perLineMarker.entries()) {
      if (line < 1 || line > lineCount) continue;
      if (marker.severity !== monaco.MarkerSeverity.Error) continue;
      const maxCol = model.getLineMaxColumn(line);
      const shortMsg = truncateInlineMessage(marker.message);
      if (!shortMsg) continue;
      decorations.push({
        range: new monaco.Range(line, maxCol, line, maxCol),
        options: {
          description: 'vf-inline-error',
          showIfCollapsed: true,
          after: {
            content: `  ${shortMsg}`,
            inlineClassName: 'vf-inline-error-text',
            inlineClassNameAffectsLetterSpacing: true,
            cursorStops: monaco.editor.InjectedTextCursorStops.None,
          },
          hoverMessage: { value: marker.message },
        },
      });
    }

    decorationsRef.current.set(decorations);
  }, []);

  const syncModelMarkers = useCallback(
    (editor) => {
      if (!editor) return;
      const model = editor.getModel();
      if (!model || model.isDisposed()) {
        callbacksRef.current.onMarkersChange?.({ errors: 0, warnings: 0, items: [] });
        decorationsRef.current?.set([]);
        return;
      }

      const markers = monaco.editor.getModelMarkers({ resource: model.uri });
      const errors = markers.filter((m) => m.severity === monaco.MarkerSeverity.Error).length;
      const warnings = markers.filter((m) => m.severity === monaco.MarkerSeverity.Warning).length;
      const items = markers
        .filter(
          (m) =>
            m.severity === monaco.MarkerSeverity.Error ||
            m.severity === monaco.MarkerSeverity.Warning
        )
        .map((m) => ({
          lineNumber: m.startLineNumber,
          column: m.startColumn,
          message: m.message,
          severity: m.severity === monaco.MarkerSeverity.Error ? 'error' : 'warning',
        }));

      callbacksRef.current.onMarkersChange?.({ errors, warnings, items });
      syncInlineErrorDecorations(editor);
    },
    [syncInlineErrorDecorations]
  );

  const bindQuickFixForModel = useCallback((model) => {
    const prevUri = registeredQuickFixUriRef.current;
    if (prevUri) {
      unregisterFridayQuickFixTarget(prevUri);
      registeredQuickFixUriRef.current = '';
    }
    if (!model || model.isDisposed()) return;
    const uri = model.uri.toString();
    registeredQuickFixUriRef.current = uri;
    registerFridayQuickFixTarget(uri, (payload) => {
      callbacksRef.current.onAskFridayAction?.('debug', payload.snippet, {
        autoDiff: true,
        errorMessage: payload.message,
        lineNumber: payload.lineNumber,
        endLineNumber: payload.endLineNumber,
        snippetStartLine: payload.snippetStartLine,
        snippetEndLine: payload.snippetEndLine,
      });
    });
  }, []);

  const disposeListeners = useCallback(() => {
    disposablesRef.current.forEach((d) => {
      try {
        d?.dispose?.();
      } catch {
        // Ignore disposal errors
      }
    });
    disposablesRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      if (javaValidationTimerRef.current) {
        clearTimeout(javaValidationTimerRef.current);
      }
      if (registeredQuickFixUriRef.current) {
        unregisterFridayQuickFixTarget(registeredQuickFixUriRef.current);
        registeredQuickFixUriRef.current = '';
      }
      if (bindingRef.current) {
        try {
          bindingRef.current.destroy();
        } catch {
          // Ignore binding cleanup errors
        }
        bindingRef.current = null;
      }
      decorationsRef.current?.set([]);
      decorationsRef.current = null;
      disposeListeners();
      callbacksRef.current.onEditorApiReady?.(null);
      editorRef.current = null;
      setEditorReady(false);
    };
  }, [disposeListeners]);

  const syncSelectionState = useCallback((editor) => {
    if (!editor) return;
    const position = editor.getPosition();
    const selection = editor.getSelection();
    const model = editor.getModel();

    let selectedText = '';
    let selectionLength = 0;
    let selectedLineCount = 0;

    if (selection && model && !selection.isEmpty()) {
      selectedText = model.getValueInRange(selection);
      selectionLength = selectedText.length;
      selectedLineCount = selection.endLineNumber - selection.startLineNumber + 1;
    }

    callbacksRef.current.onCursorChange?.({
      lineNumber: position?.lineNumber || 1,
      column: position?.column || 1,
      selectionLength,
      selectedText,
      selectedLineCount,
      hasSelection: Boolean(selection && !selection.isEmpty()),
    });
  }, []);

  const formatActiveDocument = useCallback(async (editor) => {
    if (!editor) return { ok: false, reason: 'Editor is not ready' };
    if (isReadOnlyRef.current) {
      return { ok: false, reason: 'Read-Only mode is enabled' };
    }

    const model = editor.getModel();
    if (!model || model.isDisposed()) {
      return { ok: false, reason: 'No active file open' };
    }

    const langId = model.getLanguageId();
    const currentCode = model.getValue();

    if (PRETTIER_LANGUAGES.has(langId)) {
      const result = await formatWithPrettier(currentCode, langId, {
        tabSize: settingsRef.current?.tabSize || 2,
        insertSpaces: settingsRef.current?.insertSpaces !== false,
      });

      if (!result.ok) {
        return result;
      }

      if (result.formatted !== currentCode) {
        editor.executeEdits('prettier', [
          {
            range: model.getFullModelRange(),
            text: result.formatted,
            forceMoveMarkers: true,
          },
        ]);
        editor.pushUndoStop();
      }
      return { ok: true, method: 'prettier' };
    }

    const action = editor.getAction('editor.action.formatDocument');
    if (action && action.isSupported()) {
      await action.run();
      return { ok: true, method: 'monaco' };
    }

    return { ok: false, reason: 'No formatter registered for this language' };
  }, []);

  const handleEditorDidMount = useCallback(
    (editor) => {
      editorRef.current = editor;
      setEditorReady(true);
      disposeListeners();
      decorationsRef.current = editor.createDecorationsCollection([]);

      syncSelectionState(editor);
      const initialModel = editor.getModel();
      bindQuickFixForModel(initialModel);
      syncModelMarkers(editor);

      // Register cursor & selection listener
      const cursorDisposable = editor.onDidChangeCursorSelection(() => {
        syncSelectionState(editor);
      });
      disposablesRef.current.push(cursorDisposable);

      // Watch Monaco marker updates for the active model
      const markersListener = monaco.editor.onDidChangeMarkers((uris) => {
        const model = editor.getModel();
        if (!model || model.isDisposed()) return;
        const activeUri = model.uri.toString();
        if (uris.some((u) => u.toString() === activeUri)) {
          syncModelMarkers(editor);
        }
      });
      disposablesRef.current.push(markersListener);

      // Update cursor, quick-fix handler, and markers when switching tabs/models
      const modelDisposable = editor.onDidChangeModel(() => {
        syncSelectionState(editor);
        const model = editor.getModel();
        bindQuickFixForModel(model);
        syncModelMarkers(editor);
      });
      disposablesRef.current.push(modelDisposable);

      // Ctrl+Alt+L: Format document using Prettier without mutating invalid syntax
      const formatShortcutAction = editor.addAction({
        id: 'volaitile-friday.format-document',
        label: 'Format Document (Prettier)',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyL],
        run: async (ed) => {
          const res = await formatActiveDocument(ed);
          callbacksRef.current.onFormatResult?.(res);
        },
      });
      disposablesRef.current.push(formatShortcutAction);

      // Ctrl+D: Duplicate current line or active selection
      const duplicateAction = editor.addAction({
        id: 'volaitile-friday.duplicate-line-or-selection',
        label: 'Duplicate Line or Selection',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyD],
        run: (ed) => {
          if (isReadOnlyRef.current || ed.getRawOptions().readOnly) return;
          const model = ed.getModel();
          const sel = ed.getSelection();
          if (!model || !sel) return;

          if (!sel.isEmpty()) {
            const selectedText = model.getValueInRange(sel);
            const endPos = sel.getEndPosition();
            const insertRange = new monaco.Range(
              endPos.lineNumber,
              endPos.column,
              endPos.lineNumber,
              endPos.column
            );
            ed.executeEdits('duplicate', [
              { range: insertRange, text: selectedText, forceMoveMarkers: true },
            ]);
            const lines = selectedText.split('\n');
            const newEndLine = endPos.lineNumber + lines.length - 1;
            const newEndCol =
              lines.length === 1
                ? endPos.column + selectedText.length
                : lines[lines.length - 1].length + 1;
            ed.setSelection(
              new monaco.Selection(endPos.lineNumber, endPos.column, newEndLine, newEndCol)
            );
            ed.pushUndoStop();
            return;
          }

          const pos = ed.getPosition() || { lineNumber: 1, column: 1 };
          const lineNumber = pos.lineNumber;
          const lineContent = model.getLineContent(lineNumber);
          const maxCol = model.getLineMaxColumn(lineNumber);
          const eol = model.getEOL();
          ed.executeEdits('duplicate', [
            {
              range: new monaco.Range(lineNumber, maxCol, lineNumber, maxCol),
              text: `${eol}${lineContent}`,
              forceMoveMarkers: true,
            },
          ]);
          ed.setPosition({
            lineNumber: lineNumber + 1,
            column: Math.min(pos.column, model.getLineMaxColumn(lineNumber + 1)),
          });
          ed.pushUndoStop();
        },
      });
      disposablesRef.current.push(duplicateAction);

      // Context menu actions for Friday AI
      const explainSelectionAction = editor.addAction({
        id: 'volaitile-friday.explain-selection',
        label: 'Friday AI: Explain Selected Code',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 10,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('explain', selected);
          }
        },
      });
      disposablesRef.current.push(explainSelectionAction);

      const reviewSelectionAction = editor.addAction({
        id: 'volaitile-friday.review-selection',
        label: 'Friday AI: Security Review Selected Code',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 11,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('review', selected);
          }
        },
      });
      disposablesRef.current.push(reviewSelectionAction);

      const generateFromSelectionAction = editor.addAction({
        id: 'volaitile-friday.generate-from-selection',
        label: 'Friday AI: Send Selection to Generate',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 12,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('generate', selected);
          }
        },
      });
      disposablesRef.current.push(generateFromSelectionAction);

      const refactorSelectionAction = editor.addAction({
        id: 'volaitile-friday.refactor-selection',
        label: 'Friday AI: Refactor Selected Code',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 13,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('refactor', selected);
          }
        },
      });
      disposablesRef.current.push(refactorSelectionAction);

      const debugSelectionAction = editor.addAction({
        id: 'volaitile-friday.debug-selection',
        label: 'Friday AI: Debug Selected Code',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 14,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('debug', selected);
          }
        },
      });
      disposablesRef.current.push(debugSelectionAction);

      const unitTestSelectionAction = editor.addAction({
        id: 'volaitile-friday.unit-tests-selection',
        label: 'Friday AI: Generate Unit Tests',
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 15,
        precondition: 'editorHasSelection',
        run: (ed) => {
          const model = ed.getModel();
          const sel = ed.getSelection();
          const selected = model && sel ? model.getValueInRange(sel) : '';
          if (selected.trim()) {
            callbacksRef.current.onAskFridayAction?.('unit-tests', selected);
          }
        },
      });
      disposablesRef.current.push(unitTestSelectionAction);

      // Expose imperative IDE API to parent FileEditor
      callbacksRef.current.onEditorApiReady?.({
        focus: () => editor.focus(),
        insertAtCursor: (text) => {
          const model = editor.getModel();
          if (!model) return false;
          const pos = editor.getPosition() || { lineNumber: 1, column: 1 };
          const range = new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column);
          editor.executeEdits('friday-ai', [
            { range, text, forceMoveMarkers: true },
          ]);
          editor.pushUndoStop();
          editor.focus();
          return true;
        },
        replaceSelection: (text) => {
          const model = editor.getModel();
          const selection = editor.getSelection();
          if (!model || !selection || selection.isEmpty()) return false;
          editor.executeEdits('friday-ai', [
            { range: selection, text, forceMoveMarkers: true },
          ]);
          editor.pushUndoStop();
          editor.focus();
          return true;
        },
        formatDocument: () => formatActiveDocument(editor),
        openFind: () => {
          editor.focus();
          editor.getAction('actions.find')?.run();
        },
        openFindReplace: () => {
          editor.focus();
          editor.getAction('editor.action.startFindReplaceAction')?.run();
        },
        toggleLineComment: () => {
          editor.focus();
          editor.getAction('editor.action.commentLine')?.run();
        },
        openQuickCommand: () => {
          editor.focus();
          editor.getAction('editor.action.quickCommand')?.run();
        },
        jumpToNextMarker: () => {
          editor.focus();
          editor.getAction('editor.action.marker.next')?.run();
        },
        revealPosition: (lineNumber = 1, column = 1) => {
          editor.setPosition({ lineNumber, column });
          editor.revealPositionInCenter({ lineNumber, column });
          editor.focus();
        },
        getSelectedText: () => {
          const model = editor.getModel();
          const sel = editor.getSelection();
          if (!model || !sel || sel.isEmpty()) return '';
          return model.getValueInRange(sel);
        },
      });
    },
    [
      bindQuickFixForModel,
      disposeListeners,
      formatActiveDocument,
      syncModelMarkers,
      syncSelectionState,
    ]
  );

  // Sync indentation settings onto active Monaco model whenever user toggles Spaces/TabSize
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model && !model.isDisposed()) {
      model.updateOptions({
        tabSize: settings.tabSize,
        indentSize: settings.tabSize,
        insertSpaces: settings.insertSpaces,
      });
    }
  }, [fileId, settings.tabSize, settings.insertSpaces]);

  // Re-evaluate inline error decorations immediately when the user toggles the setting
  useEffect(() => {
    if (!editorReady || !editorRef.current) return;
    syncInlineErrorDecorations(editorRef.current);
  }, [editorReady, settings.inlineErrors, syncInlineErrorDecorations]);

  // Debounced Java syntax checking (500ms after typing stops), without modifying code
  useEffect(() => {
    const editor = editorRef.current;
    if (!editorReady || !editor) return undefined;

    const model = editor.getModel();
    if (!model || model.isDisposed()) return undefined;

    if (language !== 'java') {
      monaco.editor.setModelMarkers(model, JAVA_MARKER_OWNER, []);
      return undefined;
    }

    const runJavaValidation = async () => {
      if (model.isDisposed() || model.getLanguageId() !== 'java') return;
      const snapshot = model.getValue();
      const seq = ++javaValidationSeqRef.current;
      const nextMarkers = await validateJavaSyntax(snapshot);
      if (
        seq !== javaValidationSeqRef.current ||
        model.isDisposed() ||
        model.getLanguageId() !== 'java' ||
        model.getValue() !== snapshot
      ) {
        return;
      }
      monaco.editor.setModelMarkers(model, JAVA_MARKER_OWNER, nextMarkers);
      syncModelMarkers(editor);
    };

    const scheduleJavaValidation = () => {
      if (javaValidationTimerRef.current) {
        clearTimeout(javaValidationTimerRef.current);
      }
      javaValidationTimerRef.current = setTimeout(runJavaValidation, JAVA_DEBOUNCE_MS);
    };

    scheduleJavaValidation();
    const contentSub = model.onDidChangeContent(() => {
      scheduleJavaValidation();
    });

    return () => {
      contentSub.dispose();
      if (javaValidationTimerRef.current) {
        clearTimeout(javaValidationTimerRef.current);
        javaValidationTimerRef.current = null;
      }
      javaValidationSeqRef.current += 1;
      if (!model.isDisposed()) {
        monaco.editor.setModelMarkers(model, JAVA_MARKER_OWNER, []);
      }
    };
  }, [editorReady, fileId, language, modelUriPath, syncModelMarkers]);

  // Bind Yjs text + awareness to the active Monaco model once Hocuspocus finishes syncing
  useEffect(() => {
    const editor = editorRef.current;
    if (!editorReady || !editor || !yText || !awareness || !isCollabSynced) {
      if (bindingRef.current) {
        try {
          bindingRef.current.destroy();
        } catch {
          // ignore
        }
        bindingRef.current = null;
      }
      return undefined;
    }

    const model = editor.getModel();
    if (!model || model.isDisposed()) {
      return undefined;
    }

    if (bindingRef.current) {
      try {
        bindingRef.current.destroy();
      } catch {
        // ignore
      }
      bindingRef.current = null;
    }

    applyingYjsRef.current = true;
    const binding = new MonacoBinding(yText, model, new Set([editor]), awareness);
    bindingRef.current = binding;
    applyingYjsRef.current = false;

    const handleBeforeTx = (tr) => {
      if (!tr.local) {
        applyingYjsRef.current = true;
      }
    };
    const handleAfterTx = (tr) => {
      applyingYjsRef.current = false;
      if (tr.local && tr.doc) {
        callbacksRef.current.onLocalTyping?.();
      }
    };

    const ydoc = yText.doc;
    ydoc?.on('beforeTransaction', handleBeforeTx);
    ydoc?.on('afterTransaction', handleAfterTx);

    return () => {
      ydoc?.off('beforeTransaction', handleBeforeTx);
      ydoc?.off('afterTransaction', handleAfterTx);
      try {
        binding.destroy();
      } catch {
        // ignore
      }
      if (bindingRef.current === binding) {
        bindingRef.current = null;
      }
    };
  }, [editorReady, modelUriPath, yText, awareness, isCollabSynced]);

  const handleValidate = useCallback(() => {
    if (editorRef.current) {
      syncModelMarkers(editorRef.current);
    }
  }, [syncModelMarkers]);

  const editorOptions = useMemo(
    () => ({
      fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: settings.fontSize,
      lineHeight: Math.round(settings.fontSize * 1.55),
      fontLigatures: true,
      tabSize: settings.tabSize,
      insertSpaces: settings.insertSpaces,
      detectIndentation: false,
      wordWrap: settings.wordWrap ? 'on' : 'off',
      minimap: {
        enabled: settings.minimap,
        maxColumn: 90,
        renderCharacters: false,
        showSlider: 'mouseover',
      },
      lineNumbers: settings.lineNumbers ? 'on' : 'off',
      lineNumbersMinChars: 3,
      glyphMargin: false,
      folding: true,
      foldingHighlight: true,
      showFoldingControls: 'mouseover',
      stickyScroll: { enabled: true },
      linkedEditing: true,
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      cursorStyle: 'line',
      cursorWidth: 2,
      bracketPairColorization: { enabled: true },
      guides: {
        bracketPairs: true,
        indentation: true,
      },
      autoClosingBrackets: 'always',
      autoClosingQuotes: 'always',
      autoIndent: 'full',
      formatOnPaste: true,
      formatOnType: Boolean(settings.formatOnType),
      multiCursorModifier: 'alt',
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestOnTriggerCharacters: true,
      parameterHints: { enabled: true },
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
      snippetSuggestions: 'top',
      scrollBeyondLastLine: false,
      renderLineHighlight: 'all',
      renderWhitespace: settings.renderWhitespace ? 'all' : 'selection',
      automaticLayout: true,
      padding: { top: 12, bottom: 16 },
      scrollbar: {
        verticalScrollbarSize: 8,
        horizontalScrollbarSize: 8,
        useShadows: false,
      },
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      contextmenu: true,
      mouseWheelZoom: false,
      wordBasedSuggestions: 'currentDocument',
      readOnly: isReadOnly,
      domReadOnly: isReadOnly,
    }),
    [
      settings.fontSize,
      settings.tabSize,
      settings.insertSpaces,
      settings.wordWrap,
      settings.minimap,
      settings.lineNumbers,
      settings.renderWhitespace,
      settings.formatOnType,
      isReadOnly,
    ]
  );

  const isCollabBound = Boolean(yText && awareness && isCollabSynced);

  return (
    <Editor
      height="100%"
      width="100%"
      path={modelUriPath}
      language={language}
      value={isCollabBound ? undefined : value}
      defaultValue={isCollabBound ? yText.toString() : undefined}
      theme={VOLAITILE_THEME_NAME}
      keepCurrentModel={true}
      saveViewState={true}
      loading={<EditorLoadingSkeleton />}
      options={editorOptions}
      onChange={(nextValue) =>
        onChange?.(fileId, nextValue ?? '', { isRemoteSync: applyingYjsRef.current })
      }
      onMount={handleEditorDidMount}
      onValidate={handleValidate}
    />
  );
};

export default MonacoCodePane;
