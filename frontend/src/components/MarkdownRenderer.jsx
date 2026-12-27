import { useState } from 'react';

const TOKEN_SPLIT_REGEX =
  /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|export|from|default|const|let|var|function|return|async|await|if|else|for|while|switch|case|break|try|catch|finally|throw|new|class|extends|true|false|null|undefined|def|elif|pass|with|as|public|private|interface|type)\b|\b\d+(?:\.\d+)?\b)/gm;

const KEYWORD_SET = new Set([
  'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function',
  'return', 'async', 'await', 'if', 'else', 'for', 'while', 'switch', 'case',
  'break', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends',
  'true', 'false', 'null', 'undefined', 'def', 'elif', 'pass', 'with', 'as',
  'public', 'private', 'interface', 'type',
]);

const highlightCodeLine = (line, lineIdx) => {
  const parts = line.split(TOKEN_SPLIT_REGEX);
  return (
    <span key={`line-${lineIdx}`} className="block min-h-[1.35em]">
      {parts.map((part, pIdx) => {
        if (!part) return null;
        if (part.startsWith('//') || part.startsWith('#')) {
          return (
            <span key={pIdx} className="text-white/40 italic">
              {part}
            </span>
          );
        }
        if (
          part.startsWith('"') ||
          part.startsWith("'") ||
          part.startsWith('`')
        ) {
          return (
            <span key={pIdx} className="text-primary">
              {part}
            </span>
          );
        }
        if (KEYWORD_SET.has(part)) {
          return (
            <span key={pIdx} className="text-accent font-medium">
              {part}
            </span>
          );
        }
        if (/^\d+(?:\.\d+)?$/.test(part)) {
          return (
            <span key={pIdx} className="text-amber-300">
              {part}
            </span>
          );
        }
        return part;
      })}
    </span>
  );
};

const renderInline = (str) => {
  const tokens = str.split(/(\*\*.*?\*\*|`.*?`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded-md border border-white/[0.1] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-accent/90"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return token;
  });
};

const CodeFenceBlock = ({
  code,
  lang,
  onInsertCode,
  onReplaceSelection,
  onPreviewDiff,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const lines = code.split('\n');

  return (
    <div className="my-2.5 rounded-xl border border-white/[0.1] bg-[#070707]/95 text-xs font-mono overflow-hidden shadow-tile">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[10px] text-text-muted">
        <span className="uppercase text-primary font-semibold tracking-wide">
          {lang || 'CODE'}
        </span>

        <div className="flex items-center gap-1">
          {onInsertCode && (
            <button
              type="button"
              onClick={() => onInsertCode(code)}
              className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-white/[0.08] hover:text-primary transition-colors cursor-pointer"
              title="Insert at cursor in Monaco"
            >
              Insert
            </button>
          )}
          {onReplaceSelection && (
            <button
              type="button"
              onClick={() => onReplaceSelection(code)}
              className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-white/[0.08] hover:text-accent transition-colors cursor-pointer"
              title="Replace active selection in Monaco"
            >
              Replace
            </button>
          )}
          {onPreviewDiff && (
            <button
              type="button"
              onClick={() => onPreviewDiff(code)}
              className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
              title="Open Monaco diff preview"
            >
              Diff
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="text-text-muted hover:text-white flex items-center gap-1 focus-ring rounded px-1.5 py-0.5 transition-colors cursor-pointer"
            title="Copy code"
            aria-label="Copy code block"
          >
            <i className={copied ? 'ri-check-line text-primary text-xs' : 'ri-file-copy-line text-xs'} />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="p-3 overflow-x-auto text-white leading-relaxed text-[11px]">
        <code>{lines.map((line, i) => highlightCodeLine(line, i))}</code>
      </pre>
    </div>
  );
};

export const MarkdownRenderer = ({
  text,
  isStreaming = false,
  onInsertCode,
  onReplaceSelection,
  onPreviewDiff,
}) => {
  const parts = [];
  const lines = String(text || '').split('\n');
  let inCodeBlock = false;
  let codeBuffer = [];
  let codeLang = '';

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        parts.push(
          <CodeFenceBlock
            key={`code-${index}`}
            code={codeBuffer.join('\n')}
            lang={codeLang}
            onInsertCode={onInsertCode}
            onReplaceSelection={onReplaceSelection}
            onPreviewDiff={onPreviewDiff}
          />
        );
        codeBuffer = [];
        codeLang = '';
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeLang = trimmed.slice(3).trim();
      }
      return;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      return;
    }

    if (trimmed.startsWith('### ')) {
      parts.push(
        <h4 key={`h3-${index}`} className="mt-2 mb-1 text-xs font-semibold text-white">
          {renderInline(trimmed.slice(4))}
        </h4>
      );
      return;
    }

    if (trimmed.startsWith('## ')) {
      parts.push(
        <h3 key={`h2-${index}`} className="mt-2.5 mb-1 text-[13px] font-semibold text-primary">
          {renderInline(trimmed.slice(3))}
        </h3>
      );
      return;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      parts.push(
        <div key={`li-${index}`} className="flex items-start gap-2 ml-1 my-0.5">
          <span className="text-text-faint select-none">&bull;</span>
          <span className="flex-1">{renderInline(trimmed.slice(2))}</span>
        </div>
      );
      return;
    }

    if (/^\d+\.\s/.test(trimmed)) {
      const spaceIdx = trimmed.indexOf(' ');
      parts.push(
        <div key={`oli-${index}`} className="flex items-start gap-2 ml-1 my-0.5">
          <span className="font-mono text-[10px] text-primary shrink-0 mt-0.5">
            {trimmed.slice(0, spaceIdx)}
          </span>
          <span className="flex-1">{renderInline(trimmed.slice(spaceIdx + 1))}</span>
        </div>
      );
      return;
    }

    if (trimmed.length > 0) {
      parts.push(
        <p key={`p-${index}`} className="my-1 leading-relaxed">
          {renderInline(line)}
        </p>
      );
    }
  });

  if (inCodeBlock) {
    parts.push(
      <CodeFenceBlock
        key="code-streaming-end"
        code={codeBuffer.join('\n')}
        lang={codeLang}
        onInsertCode={onInsertCode}
        onReplaceSelection={onReplaceSelection}
        onPreviewDiff={onPreviewDiff}
      />
    );
  }

  return (
    <div className="space-y-0.5">
      {parts}
      {isStreaming && (
        <span
          className="inline-block h-3.5 w-1.5 ml-1 align-middle bg-primary animate-pulse rounded-sm"
          aria-label="Streaming token"
        />
      )}
    </div>
  );
};

export default MarkdownRenderer;
