import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import { registerLiveTemplatesOnce } from './javaSnippets';

export const VOLAITILE_THEME_NAME = 'volaitile-friday-dark';

const PRETTIER_SUPPORTED_LANGUAGES = new Set([
  'java',
  'javascript',
  'typescript',
  'html',
  'css',
  'scss',
  'less',
  'json',
]);

const QUICK_FIX_LANGUAGES = [
  'java',
  'javascript',
  'typescript',
  'json',
  'html',
  'css',
  'scss',
  'less',
  'python',
];

let isInitialized = false;
let emmetDisposables = null;
let emmetPromise = null;
let formattersRegistered = false;
let quickFixRegistered = false;

const quickFixTargetHandlers = new Map();

export const registerFridayQuickFixTarget = (modelUri, handler) => {
  if (!modelUri || typeof handler !== 'function') return;
  quickFixTargetHandlers.set(String(modelUri), handler);
};

export const unregisterFridayQuickFixTarget = (modelUri) => {
  if (!modelUri) return;
  quickFixTargetHandlers.delete(String(modelUri));
};

// Lazy loader caches so Prettier + Java parser initialize once cleanly
let prettierPromise = null;
const pluginCache = new Map();
let javaDiagnosticsParserPromise = null;

const getPrettierStandalone = () => {
  if (!prettierPromise) {
    prettierPromise = import('prettier/standalone').then((mod) => mod.default || mod);
  }
  return prettierPromise;
};

const getPrettierPlugin = (name, importer) => {
  if (!pluginCache.has(name)) {
    pluginCache.set(
      name,
      importer().then((mod) => mod.default || mod)
    );
  }
  return pluginCache.get(name);
};

const loadJavaPrettierPlugin = async () => {
  // Ensure web-tree-sitter runtime resolves its wasm asset before prettier-plugin-java initializes
  await getJavaDiagnosticsParser();
  return getPrettierPlugin('java', () => import('prettier-plugin-java'));
};

const getJavaDiagnosticsParser = () => {
  if (!javaDiagnosticsParserPromise) {
    javaDiagnosticsParserPromise = (async () => {
      const [{ Parser, Language }, treeSitterWasmMod, javaGrammarWasmMod] = await Promise.all([
        import('web-tree-sitter'),
        import('web-tree-sitter/web-tree-sitter.wasm?url'),
        import('../../node_modules/prettier-plugin-java/dist/tree-sitter-java_orchard.wasm?url'),
      ]);

      const treeSitterWasmUrl = treeSitterWasmMod?.default || treeSitterWasmMod;
      await Parser.init({
        locateFile: () => treeSitterWasmUrl,
      });

      const grammarUrl = javaGrammarWasmMod?.default || javaGrammarWasmMod;

      const javaLang = await Language.load(grammarUrl);
      const parser = new Parser();
      parser.setLanguage(javaLang);
      return parser;
    })().catch((err) => {
      javaDiagnosticsParserPromise = null;
      throw err;
    });
  }
  return javaDiagnosticsParserPromise;
};

const formatPrettierErrorMessage = (err) => {
  const raw = String(err?.message || 'Syntax error prevented formatting');
  const firstLine = raw.split('\n')[0].trim();
  if (firstLine.startsWith('Failed to parse: (')) {
    return 'Java syntax error: fix syntax issues before formatting';
  }
  if (err?.loc?.start?.line) {
    return `${firstLine} (Ln ${err.loc.start.line}, Col ${err.loc.start.column || 1})`;
  }
  return firstLine;
};

/**
 * Formats source code using lazy-loaded Prettier standalone + language plugin.
 * Never alters code if parsing fails; returns an error reason instead.
 */
export const formatWithPrettier = async (code, language, { tabSize = 2, insertSpaces = true } = {}) => {
  const lang = String(language || '').toLowerCase();
  if (!PRETTIER_SUPPORTED_LANGUAGES.has(lang)) {
    return { ok: false, unsupported: true, reason: 'No Prettier formatter configured for this language' };
  }

  try {
    const prettier = await getPrettierStandalone();
    let parserName = 'babel';
    let plugins = [];

    if (lang === 'java') {
      const javaPlugin = await loadJavaPrettierPlugin();
      parserName = 'java';
      plugins = [javaPlugin];
    } else if (lang === 'javascript') {
      const [babelPlugin, estreePlugin] = await Promise.all([
        getPrettierPlugin('babel', () => import('prettier/plugins/babel')),
        getPrettierPlugin('estree', () => import('prettier/plugins/estree')),
      ]);
      parserName = 'babel';
      plugins = [babelPlugin, estreePlugin];
    } else if (lang === 'typescript') {
      const [tsPlugin, estreePlugin] = await Promise.all([
        getPrettierPlugin('typescript', () => import('prettier/plugins/typescript')),
        getPrettierPlugin('estree', () => import('prettier/plugins/estree')),
      ]);
      parserName = 'typescript';
      plugins = [tsPlugin, estreePlugin];
    } else if (lang === 'json') {
      const [babelPlugin, estreePlugin] = await Promise.all([
        getPrettierPlugin('babel', () => import('prettier/plugins/babel')),
        getPrettierPlugin('estree', () => import('prettier/plugins/estree')),
      ]);
      parserName = 'json';
      plugins = [babelPlugin, estreePlugin];
    } else if (lang === 'html') {
      const htmlPlugin = await getPrettierPlugin('html', () => import('prettier/plugins/html'));
      parserName = 'html';
      plugins = [htmlPlugin];
    } else if (lang === 'css' || lang === 'scss' || lang === 'less') {
      const cssPlugin = await getPrettierPlugin('postcss', () => import('prettier/plugins/postcss'));
      parserName = lang;
      plugins = [cssPlugin];
    }

    const formatted = await prettier.format(String(code ?? ''), {
      parser: parserName,
      plugins,
      tabWidth: Number(tabSize) || 2,
      useTabs: !insertSpaces,
    });

    return { ok: true, formatted, method: 'prettier' };
  } catch (err) {
    return {
      ok: false,
      reason: formatPrettierErrorMessage(err),
      lineNumber: err?.loc?.start?.line,
      column: err?.loc?.start?.column,
    };
  }
};

const summarizeJavaSyntaxNode = (node, lines) => {
  const startLine = (node.startPosition?.row ?? 0) + 1;
  const startCol = (node.startPosition?.column ?? 0) + 1;
  const lineText = lines[startLine - 1] || '';
  const maxCol = Math.max(2, lineText.length + 1);
  let endLine = Math.max(startLine, (node.endPosition?.row ?? startLine - 1) + 1);
  let endCol = (node.endPosition?.column ?? startCol) + 1;

  if (endLine > startLine) {
    endLine = startLine;
    endCol = maxCol;
  } else {
    endCol = Math.min(maxCol, Math.max(startCol + 1, endCol));
  }

  if (node.isMissing) {
    const tokenName = String(node.type || 'token').replace(/_/g, ' ');
    return {
      startLineNumber: startLine,
      startColumn: startCol,
      endLineNumber: endLine,
      endColumn: endCol,
      severity: monaco.MarkerSeverity.Error,
      message: `Expected ${tokenName} near column ${startCol}`,
    };
  }

  const snippet = String(node.text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36);

  return {
    startLineNumber: startLine,
    startColumn: startCol,
    endLineNumber: endLine,
    endColumn: endCol,
    severity: monaco.MarkerSeverity.Error,
    message: snippet
      ? `Java syntax error near "${snippet}"`
      : `Unexpected syntax at Ln ${startLine}, Col ${startCol}`,
  };
};

const collectTreeSitterErrors = (node, lines, out) => {
  if (!node || out.length >= 25) return;
  if (node.type === 'ERROR' || node.isMissing) {
    out.push(summarizeJavaSyntaxNode(node, lines));
    if (node.type === 'ERROR') {
      return;
    }
  }
  if (!node.hasError) return;
  const count = node.childCount || 0;
  for (let i = 0; i < count; i += 1) {
    const child = node.child(i);
    if (child && (child.hasError || child.type === 'ERROR' || child.isMissing)) {
      collectTreeSitterErrors(child, lines, out);
    }
  }
};

/**
 * Validates Java syntax using lazy-loaded web-tree-sitter / prettier-plugin-java grammar
 * and returns Monaco marker descriptors without modifying editor content.
 */
export const validateJavaSyntax = async (code) => {
  const source = String(code ?? '');
  if (!source.trim()) return [];

  try {
    const parser = await getJavaDiagnosticsParser();
    const tree = parser.parse(source);
    if (!tree) return [];

    try {
      if (!tree.rootNode?.hasError) {
        return [];
      }
      const lines = source.split('\n');
      const markers = [];
      collectTreeSitterErrors(tree.rootNode, lines, markers);

      if (markers.length === 0) {
        markers.push({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: 1,
          endColumn: Math.max(2, (lines[0] || '').length + 1),
          severity: monaco.MarkerSeverity.Error,
          message: 'Java syntax error',
        });
      }

      return markers;
    } finally {
      tree.delete();
    }
  } catch (err) {
    // Secondary check with prettier-plugin-java if tree-sitter WASM wasn't reachable
    try {
      const prettier = await getPrettierStandalone();
      const javaPlugin = await getPrettierPlugin('java', () => import('prettier-plugin-java'));
      await prettier.format(source, { parser: 'java', plugins: [javaPlugin] });
      return [];
    } catch (prettierErr) {
      return [
        {
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: 1,
          endColumn: Math.max(2, (source.split('\n')[0] || '').length + 1),
          severity: monaco.MarkerSeverity.Error,
          message: formatPrettierErrorMessage(prettierErr || err),
        },
      ];
    }
  }
};

const registerEmmetOnce = (monacoApi) => {
  if (emmetDisposables || emmetPromise || !monacoApi?.languages) return;
  emmetPromise = import('emmet-monaco-es')
    .then(({ emmetHTML, emmetCSS, emmetJSX }) => {
      if (emmetDisposables) return;
      emmetDisposables = [
        emmetHTML(monacoApi, ['html']),
        emmetCSS(monacoApi, ['css', 'scss', 'less']),
        emmetJSX(monacoApi, ['javascript', 'typescript']),
      ];
    })
    .catch(() => {
      emmetPromise = null;
    });
};

const registerPrettierFormattersOnce = (monacoApi) => {
  if (formattersRegistered || !monacoApi?.languages) return;
  formattersRegistered = true;

  monacoApi.languages.registerDocumentFormattingEditProvider(
    Array.from(PRETTIER_SUPPORTED_LANGUAGES),
    {
      provideDocumentFormattingEdits: async (model, options) => {
        const res = await formatWithPrettier(model.getValue(), model.getLanguageId(), {
          tabSize: options?.tabSize || 2,
          insertSpaces: options?.insertSpaces !== false,
        });
        if (!res.ok || typeof res.formatted !== 'string' || res.formatted === model.getValue()) {
          return [];
        }
        return [
          {
            range: model.getFullModelRange(),
            text: res.formatted,
          },
        ];
      },
    }
  );
};

const registerFridayQuickFixOnce = (monacoApi) => {
  if (quickFixRegistered || !monacoApi?.languages || !monacoApi?.editor) return;
  quickFixRegistered = true;

  monacoApi.editor.registerCommand('volaitile.friday.quickFix', (_accessor, payload) => {
    if (!payload?.modelUri) return;
    const handler = quickFixTargetHandlers.get(String(payload.modelUri));
    handler?.(payload);
  });

  monacoApi.languages.registerCodeActionProvider(
    QUICK_FIX_LANGUAGES,
    {
      provideCodeActions: (model, range, context) => {
        const contextMarkers = Array.isArray(context?.markers)
          ? context.markers.filter((m) => m.severity >= monacoApi.MarkerSeverity.Warning)
          : [];

        const markers =
          contextMarkers.length > 0
            ? contextMarkers
            : monacoApi.editor
                .getModelMarkers({ resource: model.uri })
                .filter(
                  (m) =>
                    m.severity >= monacoApi.MarkerSeverity.Warning &&
                    m.startLineNumber <= (range?.endLineNumber || 1) &&
                    (m.endLineNumber || m.startLineNumber) >= (range?.startLineNumber || 1)
                );

        if (markers.length === 0) {
          return { actions: [], dispose: () => {} };
        }

        const primary = markers[0];
        const modelUri = model.uri.toString();
        const startLine = Math.max(1, primary.startLineNumber - 3);
        const endLine = Math.min(model.getLineCount(), (primary.endLineNumber || primary.startLineNumber) + 3);
        const snippet = model.getValueInRange({
          startLineNumber: startLine,
          startColumn: 1,
          endLineNumber: endLine,
          endColumn: model.getLineMaxColumn(endLine),
        });

        const payload = {
          modelUri,
          message: primary.message,
          lineNumber: primary.startLineNumber,
          endLineNumber: primary.endLineNumber || primary.startLineNumber,
          snippetStartLine: startLine,
          snippetEndLine: endLine,
          snippet,
          markers: markers.map((m) => ({
            lineNumber: m.startLineNumber,
            column: m.startColumn,
            message: m.message,
          })),
        };

        return {
          actions: [
            {
              title: 'Fix with Friday AI',
              diagnostics: markers,
              kind: 'quickfix',
              isPreferred: true,
              command: {
                id: 'volaitile.friday.quickFix',
                title: 'Fix with Friday AI',
                arguments: [payload],
              },
            },
          ],
          dispose: () => {},
        };
      },
    },
    {
      providedCodeActionKinds: ['quickfix'],
    }
  );
};

/**
 * Initializes local Monaco workers, compiler defaults, live templates, Emmet,
 * Prettier document formatters, Friday Quick Fix, and the Volaitile Friday dark theme.
 * Safe to call multiple times (idempotent; providers are registered once only).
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

  registerEmmetOnce(monaco);
  registerLiveTemplatesOnce(monaco);
  registerPrettierFormattersOnce(monaco);
  registerFridayQuickFixOnce(monaco);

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
