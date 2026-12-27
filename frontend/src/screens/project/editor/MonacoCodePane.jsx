import { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import Editor from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import { ensureMonacoConfigured, VOLAITILE_THEME_NAME, monaco } from '../../../utils/monacoSetup';

// Configure Monaco workers & theme eagerly when this lazy chunk loads
ensureMonacoConfigured();

const EditorLoadingSkeleton = () => (
  <div className="flex h-full w-full flex-col gap-2.5 bg-bg p-4 font-mono text-xs">
    <div className="h-3.5 w-48 rounded bg-white/[0.05] skeleton-shimmer" />
    <div className="h-3.5 w-72 rounded bg-white/[0.04] skeleton-shimmer" />
    <div className="h-3.5 w-60 rounded bg-white/[0.04] skeleton-shimmer" />
    <div className="h-3.5 w-80 rounded bg-white/[0.03] skeleton-shimmer" />
    <div className="h-3.5 w-52 rounded bg-white/[0.03] skeleton-shimmer" />
  </div>
);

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
  onSaveShortcut,
  onEditorApiReady,
}) => {
  const editorRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);
  const bindingRef = useRef(null);
  const applyingYjsRef = useRef(false);
  const disposablesRef = useRef([]);
  const callbacksRef = useRef({
    onCursorChange,
    onMarkersChange,
    onAskFridayAction,
    onSaveShortcut,
    onLocalTyping,
  });

  useEffect(() => {
    callbacksRef.current = {
      onCursorChange,
      onMarkersChange,
      onAskFridayAction,
      onSaveShortcut,
      onLocalTyping,
    };
  }, [onCursorChange, onMarkersChange, onAskFridayAction, onSaveShortcut, onLocalTyping]);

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
      if (bindingRef.current) {
        try {
          bindingRef.current.destroy();
        } catch {
          // Ignore binding cleanup errors
        }
        bindingRef.current = null;
      }
      disposeListeners();
      onEditorApiReady?.(null);
      editorRef.current = null;
      setEditorReady(false);
    };
  }, [disposeListeners, onEditorApiReady]);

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

  const handleEditorDidMount = useCallback(
    (editor) => {
      editorRef.current = editor;
      setEditorReady(true);
      disposeListeners();

      // Sync initial cursor & markers
      syncSelectionState(editor);

      // Register cursor & selection listener
      const cursorDisposable = editor.onDidChangeCursorSelection(() => {
        syncSelectionState(editor);
      });
      disposablesRef.current.push(cursorDisposable);

      // Update cursor info when switching models
      const modelDisposable = editor.onDidChangeModel(() => {
        syncSelectionState(editor);
        const model = editor.getModel();
        if (model) {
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
        } else {
          callbacksRef.current.onMarkersChange?.({ errors: 0, warnings: 0, items: [] });
        }
      });
      disposablesRef.current.push(modelDisposable);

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
      onEditorApiReady?.({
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
        formatDocument: async () => {
          const action = editor.getAction('editor.action.formatDocument');
          if (action && action.isSupported()) {
            await action.run();
            return { ok: true, method: 'monaco' };
          }
          // Fallback formatter for JSON if service worker isn't ready
          const model = editor.getModel();
          const langId = model?.getLanguageId();
          if (model && langId === 'json') {
            try {
              const parsed = JSON.parse(model.getValue());
              const formatted = JSON.stringify(parsed, null, settings.tabSize || 2) + '\n';
              editor.executeEdits('formatter', [
                { range: model.getFullModelRange(), text: formatted, forceMoveMarkers: true },
              ]);
              editor.pushUndoStop();
              return { ok: true, method: 'json-fallback' };
            } catch {
              return { ok: false, reason: 'Invalid JSON syntax' };
            }
          }
          return { ok: false, reason: 'No formatter registered for this language' };
        },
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
    [disposeListeners, onEditorApiReady, settings.tabSize, syncSelectionState]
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

  const handleValidate = useCallback((markers) => {
    if (!Array.isArray(markers)) {
      callbacksRef.current.onMarkersChange?.({ errors: 0, warnings: 0, items: [] });
      return;
    }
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
  }, []);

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
      multiCursorModifier: 'alt',
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestOnTriggerCharacters: true,
      parameterHints: { enabled: true },
      acceptSuggestionOnEnter: 'on',
      snippetSuggestions: 'inline',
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
