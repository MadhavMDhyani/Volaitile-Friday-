import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';

export const VOLAITILE_THEME_NAME = 'volaitile-friday-dark';

let isInitialized = false;

/**
 * Initializes local Monaco workers, compiler defaults, and the Volaitile Friday dark theme.
 * Safe to call multiple times (idempotent).
 */
export const ensureMonacoConfigured = () => {
  if (isInitialized) return monaco;

  if (typeof self !== 'undefined') {
    self.MonacoEnvironment = {
      getWorker(_, label) {
        if (label === 'json') return new jsonWorker();
        if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
        if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
        if (label === 'typescript' || label === 'javascript') return new tsWorker();
        return new editorWorker();
      },
    };
  }

  loader.config({ monaco });

  // Configure JS/TS language services for modern React + Node development without
  // noisy missing-module semantic squiggles in virtual single-file/project buffers.
  const tsDefaults = monaco.languages.typescript?.typescriptDefaults;
  const jsDefaults = monaco.languages.typescript?.javascriptDefaults;

  if (tsDefaults && jsDefaults) {
    const sharedCompilerOptions = {
      target: monaco.languages.typescript.ScriptTarget.ESNext,
      module: monaco.languages.typescript.ModuleKind.ESNext,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      allowNonTsExtensions: true,
      allowJs: true,
      checkJs: false,
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      noEmit: true,
    };

    tsDefaults.setCompilerOptions(sharedCompilerOptions);
    jsDefaults.setCompilerOptions(sharedCompilerOptions);

    tsDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });
    jsDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    tsDefaults.setEagerModelSync(true);
    jsDefaults.setEagerModelSync(true);
  }

  if (monaco.languages.json?.jsonDefaults) {
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: true,
      trailingCommas: 'ignore',
    });
  }

  // Define Volaitile Friday custom theme matching #121419 / #1A1D24 / #2C313B / #ECEEF2 / #7D8CFF / #D4F25A
  monaco.editor.defineTheme(VOLAITILE_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: 'ECEEF2', background: '121419' },
      { token: 'comment', foreground: '9CA3B0', fontStyle: 'italic' },
      { token: 'comment.doc', foreground: '9CA3B0', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7D8CFF' },
      { token: 'keyword.control', foreground: '7D8CFF' },
      { token: 'storage', foreground: '7D8CFF' },
      { token: 'storage.type', foreground: '7D8CFF' },
      { token: 'operator', foreground: '93C5FD' },
      { token: 'string', foreground: 'A5D6A7' },
      { token: 'string.escape', foreground: 'D4F25A' },
      { token: 'string.key.json', foreground: '7D8CFF' },
      { token: 'string.value.json', foreground: 'A5D6A7' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'number.hex', foreground: 'FBBF24' },
      { token: 'constant', foreground: 'F59E0B' },
      { token: 'boolean', foreground: 'F59E0B' },
      { token: 'type', foreground: '93C5FD' },
      { token: 'type.identifier', foreground: '93C5FD' },
      { token: 'class', foreground: '93C5FD' },
      { token: 'interface', foreground: '7D8CFF' },
      { token: 'function', foreground: 'D4F25A' },
      { token: 'identifier', foreground: 'ECEEF2' },
      { token: 'variable', foreground: 'ECEEF2' },
      { token: 'parameter', foreground: 'CBD5E1' },
      { token: 'tag', foreground: '7D8CFF' },
      { token: 'attribute.name', foreground: '93C5FD' },
      { token: 'attribute.value', foreground: 'A5D6A7' },
      { token: 'delimiter', foreground: '9CA3B0' },
      { token: 'delimiter.bracket', foreground: 'CBD5E1' },
      { token: 'regexp', foreground: '4ADE80' },
      { token: 'invalid', foreground: 'F87171', background: '2B1619' },
    ],
    colors: {
      'editor.background': '#121419',
      'editor.foreground': '#ECEEF2',
      'editorGutter.background': '#121419',
      'editorLineNumber.foreground': '#9CA3B080',
      'editorLineNumber.activeForeground': '#ECEEF2',
      'editorCursor.foreground': '#D4F25A',
      'editorCursor.background': '#121419',
      'editor.lineHighlightBackground': '#1A1D24',
      'editor.lineHighlightBorder': '#2C313B80',
      'editor.selectionBackground': '#7D8CFF38',
      'editor.selectionHighlightBackground': '#7D8CFF22',
      'editor.inactiveSelectionBackground': '#7D8CFF1F',
      'editor.wordHighlightBackground': '#7D8CFF24',
      'editor.wordHighlightStrongBackground': '#7D8CFF33',
      'editor.findMatchBackground': '#D4F25A40',
      'editor.findMatchHighlightBackground': '#D4F25A24',
      'editor.findMatchBorder': '#D4F25AAA',
      'editorIndentGuide.background1': '#2C313B',
      'editorIndentGuide.activeBackground1': '#7D8CFF66',
      'editorBracketMatch.background': '#7D8CFF28',
      'editorBracketMatch.border': '#7D8CFF88',
      'editorBracketHighlight.foreground1': '#7D8CFF',
      'editorBracketHighlight.foreground2': '#D4F25A',
      'editorBracketHighlight.foreground3': '#9CA3B0',
      'editorWhitespace.foreground': '#2C313B',
      'editorRuler.foreground': '#2C313B',
      'editorOverviewRuler.border': '#2C313B',
      'editorOverviewRuler.errorForeground': '#F87171CC',
      'editorOverviewRuler.warningForeground': '#FBBF24CC',
      'editorOverviewRuler.findMatchForeground': '#D4F25ACC',
      'editorError.foreground': '#F87171',
      'editorWarning.foreground': '#FBBF24',
      'editorInfo.foreground': '#7D8CFF',
      'editorWidget.background': '#1A1D24',
      'editorWidget.foreground': '#ECEEF2',
      'editorWidget.border': '#2C313B',
      'editorSuggestWidget.background': '#1A1D24',
      'editorSuggestWidget.border': '#2C313B',
      'editorSuggestWidget.foreground': '#ECEEF2',
      'editorSuggestWidget.selectedBackground': '#7D8CFF2E',
      'editorSuggestWidget.highlightForeground': '#7D8CFF',
      'editorHoverWidget.background': '#1A1D24',
      'editorHoverWidget.border': '#2C313B',
      'input.background': '#121419',
      'input.border': '#2C313B',
      'input.foreground': '#ECEEF2',
      'focusBorder': '#7D8CFF',
      'minimap.background': '#121419',
      'minimap.selectionHighlight': '#7D8CFF66',
      'minimap.findMatchHighlight': '#D4F25A88',
      'scrollbar.shadow': '#121419',
      'scrollbarSlider.background': '#2C313B',
      'scrollbarSlider.hoverBackground': '#7D8CFF55',
      'scrollbarSlider.activeBackground': '#7D8CFF88',
      'list.activeSelectionBackground': '#7D8CFF2E',
      'list.hoverBackground': '#1A1D24',
    },
  });

  isInitialized = true;
  return monaco;
};

/**
 * Disposes a cached Monaco model by URI when a file is deleted or renamed.
 */
export const disposeMonacoModel = (uriPath) => {
  if (!uriPath) return;
  try {
    const uri = monaco.Uri.parse(uriPath);
    const model = monaco.editor.getModel(uri);
    if (model && !model.isDisposed()) {
      model.dispose();
    }
  } catch {
    // Ignore invalid URI disposal attempts
  }
};

export { monaco };
