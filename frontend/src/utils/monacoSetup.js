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

  // Define Volaitile Friday custom theme matching #070707 / #33BC65 / #12DCEF / #5DFFD9
  monaco.editor.defineTheme(VOLAITILE_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: 'E6EDF3', background: '070707' },
      { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
      { token: 'comment.doc', foreground: '7C8594', fontStyle: 'italic' },
      { token: 'keyword', foreground: '12DCEF' },
      { token: 'keyword.control', foreground: '12DCEF' },
      { token: 'storage', foreground: '12DCEF' },
      { token: 'storage.type', foreground: '12DCEF' },
      { token: 'operator', foreground: '93C5FD' },
      { token: 'string', foreground: '5DFFD9' },
      { token: 'string.escape', foreground: '33BC65' },
      { token: 'string.key.json', foreground: '7DD3FC' },
      { token: 'string.value.json', foreground: '5DFFD9' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'number.hex', foreground: 'FBBF24' },
      { token: 'constant', foreground: 'F59E0B' },
      { token: 'boolean', foreground: 'F59E0B' },
      { token: 'type', foreground: '7DD3FC' },
      { token: 'type.identifier', foreground: '7DD3FC' },
      { token: 'class', foreground: '7DD3FC' },
      { token: 'interface', foreground: '67E8F9' },
      { token: 'function', foreground: '33BC65' },
      { token: 'identifier', foreground: 'E6EDF3' },
      { token: 'variable', foreground: 'E6EDF3' },
      { token: 'parameter', foreground: 'CBD5E1' },
      { token: 'tag', foreground: '33BC65' },
      { token: 'attribute.name', foreground: '67E8F9' },
      { token: 'attribute.value', foreground: '5DFFD9' },
      { token: 'delimiter', foreground: '94A3B8' },
      { token: 'delimiter.bracket', foreground: 'CBD5E1' },
      { token: 'regexp', foreground: '34D399' },
      { token: 'invalid', foreground: 'F87171', background: '7F1D1D33' },
    ],
    colors: {
      'editor.background': '#070707',
      'editor.foreground': '#E6EDF3',
      'editorGutter.background': '#070707',
      'editorLineNumber.foreground': '#FFFFFF3D',
      'editorLineNumber.activeForeground': '#33BC65',
      'editorCursor.foreground': '#5DFFD9',
      'editorCursor.background': '#070707',
      'editor.lineHighlightBackground': '#FFFFFF0A',
      'editor.lineHighlightBorder': '#FFFFFF0F',
      'editor.selectionBackground': '#33BC6538',
      'editor.selectionHighlightBackground': '#12DCEF22',
      'editor.inactiveSelectionBackground': '#33BC651F',
      'editor.wordHighlightBackground': '#12DCEF24',
      'editor.wordHighlightStrongBackground': '#33BC6533',
      'editor.findMatchBackground': '#12DCEF45',
      'editor.findMatchHighlightBackground': '#12DCEF24',
      'editor.findMatchBorder': '#5DFFD9AA',
      'editorIndentGuide.background1': '#FFFFFF12',
      'editorIndentGuide.activeBackground1': '#33BC6566',
      'editorBracketMatch.background': '#12DCEF28',
      'editorBracketMatch.border': '#12DCEF88',
      'editorBracketHighlight.foreground1': '#5DFFD9',
      'editorBracketHighlight.foreground2': '#12DCEF',
      'editorBracketHighlight.foreground3': '#33BC65',
      'editorWhitespace.foreground': '#FFFFFF1F',
      'editorRuler.foreground': '#FFFFFF12',
      'editorOverviewRuler.border': '#FFFFFF14',
      'editorOverviewRuler.errorForeground': '#F87171CC',
      'editorOverviewRuler.warningForeground': '#FBBF24CC',
      'editorOverviewRuler.findMatchForeground': '#12DCEFCC',
      'editorError.foreground': '#F87171',
      'editorWarning.foreground': '#FBBF24',
      'editorInfo.foreground': '#12DCEF',
      'editorWidget.background': '#0C0C0C',
      'editorWidget.foreground': '#E6EDF3',
      'editorWidget.border': '#FFFFFF29',
      'editorSuggestWidget.background': '#0C0C0C',
      'editorSuggestWidget.border': '#FFFFFF24',
      'editorSuggestWidget.foreground': '#E6EDF3',
      'editorSuggestWidget.selectedBackground': '#33BC652E',
      'editorSuggestWidget.highlightForeground': '#5DFFD9',
      'editorHoverWidget.background': '#0C0C0C',
      'editorHoverWidget.border': '#FFFFFF24',
      'input.background': '#121212',
      'input.border': '#FFFFFF29',
      'input.foreground': '#FFFFFF',
      'focusBorder': '#5DFFD9',
      'minimap.background': '#070707',
      'minimap.selectionHighlight': '#33BC6566',
      'minimap.findMatchHighlight': '#12DCEF88',
      'scrollbar.shadow': '#00000080',
      'scrollbarSlider.background': '#FFFFFF1A',
      'scrollbarSlider.hoverBackground': '#33BC6555',
      'scrollbarSlider.activeBackground': '#33BC6588',
      'list.activeSelectionBackground': '#33BC652E',
      'list.hoverBackground': '#FFFFFF0D',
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
