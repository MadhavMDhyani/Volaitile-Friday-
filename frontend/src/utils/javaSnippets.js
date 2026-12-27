export const JAVA_LIVE_TEMPLATES = [
  {
    trigger: 'sout',
    label: 'sout',
    detail: 'System.out.println()',
    documentation: 'Prints a message to standard output',
    insertText: 'System.out.println(${1});$0',
  },
  {
    trigger: 'serr',
    label: 'serr',
    detail: 'System.err.println()',
    documentation: 'Prints a message to standard error',
    insertText: 'System.err.println(${1});$0',
  },
  {
    trigger: 'soutv',
    label: 'soutv',
    detail: 'System.out.println("var = " + var)',
    documentation: 'Prints a variable name and its value',
    insertText: 'System.out.println("${1:expr} = " + ${1:expr});$0',
  },
  {
    trigger: 'psvm',
    label: 'psvm',
    detail: 'public static void main(String[] args)',
    documentation: 'Standard Java main entry method',
    insertText: 'public static void main(String[] args) {\n\t$0\n}',
  },
  {
    trigger: 'main',
    label: 'main',
    detail: 'public static void main(String[] args)',
    documentation: 'Standard Java main entry method',
    insertText: 'public static void main(String[] args) {\n\t$0\n}',
  },
  {
    trigger: 'fori',
    label: 'fori',
    detail: 'Indexed for loop',
    documentation: 'Creates an indexed for loop',
    insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t$0\n}',
  },
  {
    trigger: 'iter',
    label: 'iter',
    detail: 'Enhanced for-each loop',
    documentation: 'Iterates over an iterable or array',
    insertText: 'for (${1:var} ${2:item} : ${3:collection}) {\n\t$0\n}',
  },
  {
    trigger: 'ifn',
    label: 'ifn',
    detail: 'if (obj == null)',
    documentation: 'Checks whether an object is null',
    insertText: 'if (${1:obj} == null) {\n\t$0\n}',
  },
  {
    trigger: 'inn',
    label: 'inn',
    detail: 'if (obj != null)',
    documentation: 'Checks whether an object is not null',
    insertText: 'if (${1:obj} != null) {\n\t$0\n}',
  },
  {
    trigger: 'psf',
    label: 'psf',
    detail: 'public static final constant',
    documentation: 'Declares a public static final constant',
    insertText: 'public static final ${1:type} ${2:NAME} = ${3:value};$0',
  },
  {
    trigger: 'St',
    label: 'St',
    detail: 'String',
    documentation: 'Inserts String type',
    insertText: 'String ${0}',
  },
];

export const JS_LIVE_TEMPLATES = [
  {
    trigger: 'clg',
    label: 'clg',
    detail: 'console.log()',
    documentation: 'Logs output to the browser or Node console',
    insertText: 'console.log(${1});$0',
  },
];

export const PYTHON_LIVE_TEMPLATES = [
  {
    trigger: 'def',
    label: 'def',
    detail: 'def fn(args):',
    documentation: 'Defines a Python function',
    insertText: 'def ${1:name}(${2:args}):\n\t${0:pass}',
  },
  {
    trigger: 'main',
    label: 'main',
    detail: 'if __name__ == "__main__":',
    documentation: 'Python script entry point guard',
    insertText: 'if __name__ == "__main__":\n\t${0:main()}',
  },
];

export const LIVE_TEMPLATE_GROUPS = [
  { language: 'Java', items: JAVA_LIVE_TEMPLATES },
  { language: 'JS / TS', items: JS_LIVE_TEMPLATES },
  { language: 'Python', items: PYTHON_LIVE_TEMPLATES },
];

/**
 * Determines whether the end of `textBeforeCursor` falls inside a string literal
 * or comment for Java, JS/TS, or Python.
 */
export const isOffsetInStringOrComment = (textBeforeCursor = '', languageId = 'java') => {
  const lang = String(languageId || '').toLowerCase();
  const isPython = lang === 'python';
  const isJsLike = lang === 'javascript' || lang === 'typescript';

  let state = 'code'; // 'code' | 'line_comment' | 'block_comment' | 'single' | 'double' | 'triple_single' | 'triple_double' | 'template'
  const templateBraceDepthStack = [];

  for (let i = 0; i < textBeforeCursor.length; i += 1) {
    const ch = textBeforeCursor[i];
    const next = textBeforeCursor[i + 1];
    const next2 = textBeforeCursor[i + 2];

    if (state === 'line_comment') {
      if (ch === '\n' || ch === '\r') {
        state = 'code';
      }
      continue;
    }

    if (state === 'block_comment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 1;
      }
      continue;
    }

    if (state === 'triple_single') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === "'" && next === "'" && next2 === "'") {
        state = 'code';
        i += 2;
      }
      continue;
    }

    if (state === 'triple_double') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"' && next === '"' && next2 === '"') {
        state = 'code';
        i += 2;
      }
      continue;
    }

    if (state === 'single') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '\n') {
        state = 'code';
      }
      continue;
    }

    if (state === 'double') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"' || (!isPython && ch === '\n')) {
        state = 'code';
      }
      continue;
    }

    if (state === 'template') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '$' && next === '{') {
        templateBraceDepthStack.push(1);
        state = 'code';
        i += 1;
        continue;
      }
      if (ch === '`') {
        state = 'code';
      }
      continue;
    }

    // state === 'code'
    if (isJsLike && templateBraceDepthStack.length > 0) {
      if (ch === '{') {
        templateBraceDepthStack[templateBraceDepthStack.length - 1] += 1;
        continue;
      }
      if (ch === '}') {
        const top = templateBraceDepthStack[templateBraceDepthStack.length - 1] - 1;
        if (top <= 0) {
          templateBraceDepthStack.pop();
          state = 'template';
          continue;
        }
        templateBraceDepthStack[templateBraceDepthStack.length - 1] = top;
        continue;
      }
    }

    if (isPython && ch === '#') {
      state = 'line_comment';
      continue;
    }

    if (!isPython && ch === '/' && next === '/') {
      state = 'line_comment';
      i += 1;
      continue;
    }

    if (!isPython && ch === '/' && next === '*') {
      state = 'block_comment';
      i += 1;
      continue;
    }

    if (isPython && ch === "'" && next === "'" && next2 === "'") {
      state = 'triple_single';
      i += 2;
      continue;
    }

    if (isPython && ch === '"' && next === '"' && next2 === '"') {
      state = 'triple_double';
      i += 2;
      continue;
    }

    if (ch === "'") {
      state = 'single';
      continue;
    }

    if (ch === '"') {
      state = 'double';
      continue;
    }

    if (isJsLike && ch === '`') {
      state = 'template';
      continue;
    }
  }

  return state !== 'code';
};

export const isCursorInStringOrComment = (model, position, languageId) => {
  if (!model || !position) return false;
  const textBeforeCursor = model.getValueInRange({
    startLineNumber: 1,
    startColumn: 1,
    endLineNumber: position.lineNumber,
    endColumn: position.column,
  });
  return isOffsetInStringOrComment(textBeforeCursor, languageId);
};

let snippetsRegistered = false;

const buildCompletionProvider = (monacoApi, languageId, templates) => ({
  provideCompletionItems: (model, position) => {
    if (isCursorInStringOrComment(model, position, languageId)) {
      return { suggestions: [] };
    }

    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };

    const suggestions = templates.map((tpl) => ({
      label: tpl.label,
      kind: monacoApi.languages.CompletionItemKind.Snippet,
      documentation: `${tpl.documentation}\n\n${tpl.detail}`,
      detail: `${tpl.detail} (Live Template)`,
      insertText: tpl.insertText,
      insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      sortText: `00_${tpl.trigger}`,
      range,
    }));

    return { suggestions };
  },
});

/**
 * Registers Java, JavaScript/TypeScript, and Python live templates once only.
 */
export const registerLiveTemplatesOnce = (monacoApi) => {
  if (snippetsRegistered || !monacoApi?.languages) return false;
  snippetsRegistered = true;

  monacoApi.languages.registerCompletionItemProvider(
    'java',
    buildCompletionProvider(monacoApi, 'java', JAVA_LIVE_TEMPLATES)
  );
  monacoApi.languages.registerCompletionItemProvider(
    'javascript',
    buildCompletionProvider(monacoApi, 'javascript', JS_LIVE_TEMPLATES)
  );
  monacoApi.languages.registerCompletionItemProvider(
    'typescript',
    buildCompletionProvider(monacoApi, 'typescript', JS_LIVE_TEMPLATES)
  );
  monacoApi.languages.registerCompletionItemProvider(
    'python',
    buildCompletionProvider(monacoApi, 'python', PYTHON_LIVE_TEMPLATES)
  );

  return true;
};
