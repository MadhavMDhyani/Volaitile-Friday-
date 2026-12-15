/**
 * Language detection, display names, and file-type icon mapping for Monaco Editor
 * and the Volaitile Friday IDE workspace.
 */

const EXTENSION_TO_LANGUAGE = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  pyw: 'python',
  java: 'java',
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  json: 'json',
  jsonc: 'json',
  sql: 'sql',
  pgsql: 'pgsql',
  mysql: 'mysql',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  xml: 'xml',
  svg: 'xml',
  plist: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  env: 'ini',
  ini: 'ini',
  toml: 'ini',
  conf: 'ini',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  swift: 'swift',
  kt: 'kotlin',
  kts: 'kotlin',
  graphql: 'graphql',
  gql: 'graphql',
  dockerfile: 'dockerfile',
  ps1: 'powershell',
  bat: 'bat',
  cmd: 'bat',
  txt: 'plaintext',
};

const SPECIAL_FILENAME_TO_LANGUAGE = {
  dockerfile: 'dockerfile',
  makefile: 'plaintext',
  '.env': 'ini',
  '.env.local': 'ini',
  '.env.example': 'ini',
  '.gitignore': 'plaintext',
  '.eslintrc': 'json',
  '.prettierrc': 'json',
};

const LANGUAGE_DISPLAY_NAMES = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  less: 'LESS',
  json: 'JSON',
  sql: 'SQL',
  pgsql: 'PostgreSQL',
  mysql: 'MySQL',
  markdown: 'Markdown',
  xml: 'XML',
  yaml: 'YAML',
  shell: 'Shell / Bash',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  rust: 'Rust',
  ruby: 'Ruby',
  php: 'PHP',
  swift: 'Swift',
  kotlin: 'Kotlin',
  graphql: 'GraphQL',
  dockerfile: 'Dockerfile',
  powershell: 'PowerShell',
  bat: 'Batch',
  ini: 'Config / INI',
  plaintext: 'Plain Text',
};

/**
 * Infers the Monaco language identifier from a file name or path.
 * Falls back to provided languageHint if valid, otherwise 'plaintext'.
 */
export const detectMonacoLanguage = (filenameOrPath = '', languageHint = '') => {
  const clean = String(filenameOrPath || '').trim();
  const baseName = clean.split('/').pop().toLowerCase();

  if (baseName && SPECIAL_FILENAME_TO_LANGUAGE[baseName]) {
    return SPECIAL_FILENAME_TO_LANGUAGE[baseName];
  }

  if (baseName.startsWith('.env.')) {
    return 'ini';
  }

  const lastDot = baseName.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < baseName.length - 1) {
    const ext = baseName.slice(lastDot + 1);
    if (EXTENSION_TO_LANGUAGE[ext]) {
      return EXTENSION_TO_LANGUAGE[ext];
    }
  }

  if (languageHint) {
    const normalized = String(languageHint).toLowerCase().trim();
    if (normalized === 'bash') return 'shell';
    if (normalized === 'text') return 'plaintext';
    if (LANGUAGE_DISPLAY_NAMES[normalized]) return normalized;
  }

  return 'plaintext';
};

/**
 * Returns human-friendly label for status bar and badges.
 */
export const getLanguageDisplayName = (monacoLanguage = 'plaintext') => {
  return LANGUAGE_DISPLAY_NAMES[monacoLanguage] || monacoLanguage.toUpperCase();
};

/**
 * Maps Monaco language ID to a language supported by Friday AI backend validation.
 */
export const toAiAssistantLanguage = (monacoLanguage = 'javascript') => {
  const supported = new Set([
    'javascript',
    'typescript',
    'python',
    'java',
    'html',
    'css',
    'sql',
    'json',
    'markdown',
    'yaml',
    'xml',
    'go',
    'rust',
    'cpp',
    'c',
    'csharp',
    'php',
    'ruby',
  ]);
  if (monacoLanguage === 'shell') return 'bash';
  if (supported.has(monacoLanguage)) return monacoLanguage;
  return 'javascript';
};

/**
 * Returns RemixIcon class and accent color for file explorer & editor tabs.
 */
export const getFileIconInfo = (filenameOrPath = '') => {
  const clean = String(filenameOrPath || '').trim().toLowerCase();
  const baseName = clean.split('/').pop();
  const ext = baseName.includes('.') ? baseName.split('.').pop() : '';

  if (baseName === 'package.json' || ext === 'json' || ext === 'jsonc') {
    return { icon: 'ri-braces-line', colorClass: 'text-amber-300/90' };
  }
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
    return { icon: 'ri-javascript-line', colorClass: 'text-yellow-300/90' };
  }
  if (ext === 'jsx' || ext === 'tsx') {
    return { icon: 'ri-reactjs-line', colorClass: 'text-accent' };
  }
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') {
    return { icon: 'ri-code-s-slash-line', colorClass: 'text-sky-400' };
  }
  if (ext === 'py' || ext === 'pyw') {
    return { icon: 'ri-terminal-box-line', colorClass: 'text-primary' };
  }
  if (ext === 'java') {
    return { icon: 'ri-cup-line', colorClass: 'text-orange-400/90' };
  }
  if (ext === 'html' || ext === 'htm') {
    return { icon: 'ri-html5-line', colorClass: 'text-orange-400' };
  }
  if (ext === 'css' || ext === 'scss' || ext === 'less') {
    return { icon: 'ri-css3-line', colorClass: 'text-accent' };
  }
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx') {
    return { icon: 'ri-markdown-line', colorClass: 'text-primary' };
  }
  if (ext === 'sql' || ext === 'pgsql' || ext === 'mysql') {
    return { icon: 'ri-database-2-line', colorClass: 'text-glow' };
  }
  if (ext === 'yml' || ext === 'yaml' || ext === 'xml' || ext === 'svg') {
    return { icon: 'ri-file-settings-line', colorClass: 'text-emerald-300/85' };
  }
  if (ext === 'sh' || ext === 'bash' || ext === 'zsh' || baseName === 'dockerfile') {
    return { icon: 'ri-terminal-line', colorClass: 'text-primary' };
  }
  if (baseName.startsWith('.env') || ext === 'ini' || ext === 'toml') {
    return { icon: 'ri-settings-3-line', colorClass: 'text-text-secondary' };
  }
  return { icon: 'ri-file-code-line', colorClass: 'text-primary/85' };
};

/**
 * Generates a stable virtual URI for Monaco models so language services
 * (TS/JS/JSON/CSS/HTML) use the file extension while keeping models isolated per file ID.
 */
export const getModelUriPath = (file) => {
  if (!file?._id) return '';
  const rawPath = (file.path || file.name || 'untitled.txt').replace(/^\/+/, '');
  return `inmemory://vf/${file._id}/${rawPath}`;
};
