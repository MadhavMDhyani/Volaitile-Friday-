export const ProductMockup = () => {
  const codeLines = [
    { num: 1, content: <><span className="text-primary">import</span> jwt <span className="text-primary">from</span> <span className="text-success">&apos;jsonwebtoken&apos;</span>;</> },
    { num: 2, content: <><span className="text-primary">import</span> redisService <span className="text-primary">from</span> <span className="text-success">&apos;../service/redis.service.js&apos;</span>;</> },
    { num: 3, content: <>&nbsp;</> },
    { num: 4, content: <><span className="text-primary">export const</span> <span className="text-text font-medium">authUser</span> = <span className="text-primary">async</span> (req, res, next) =&gt; &#123;</> },
    { num: 5, content: <>  <span className="text-primary">const</span> token = extractToken(req);</> },
    { num: 6, content: <>  <span className="text-primary">if</span> (!token) <span className="text-primary">return</span> res.status(401).json(&#123; error: <span className="text-success">&apos;Unauthorized&apos;</span> &#125;);</> },
    { num: 7, content: <>&nbsp;</> },
    { num: 8, content: <>  <span className="text-primary">const</span> revoked = <span className="text-primary">await</span> redisService.get(token);</> },
    { num: 9, content: <>  <span className="text-primary">if</span> (revoked) <span className="text-primary">return</span> res.status(401).json(&#123; error: <span className="text-success">&apos;Unauthorized&apos;</span> &#125;);</> },
    { num: 10, content: <>&nbsp;</> },
    { num: 11, content: <>  req.user = jwt.verify(token, process.env.JWT_SECRET);</> },
    { num: 12, content: <>  <span className="text-primary">return</span> next();</> },
    { num: 13, content: <>&#125;;</> },
  ];

  return (
    <div
      className="theme-dark rounded-[10px] border border-border bg-bg text-text overflow-hidden"
      aria-label="Preview of the Volaitile Friday workspace showing file explorer, Monaco editor, team chat, and Friday AI"
    >
      {/* Workspace Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5 text-xs font-mono">
        <div className="flex items-center gap-2.5 min-w-0">
          <i className="ri-folder-3-line text-primary text-sm shrink-0" />
          <span className="font-medium text-text truncate">auth-service</span>
          <span className="rounded-full border border-border bg-raised px-2 py-0.5 text-xs text-muted">
            Owner
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-xs text-success">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Live · 2
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-[6px] border border-border bg-raised px-2 py-0.5 text-xs text-muted">
            Members 2
          </span>
        </div>
      </div>

      {/* 3-Column IDE Layout (stacks cleanly on narrow screens, 12-col split on desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 text-xs">
        {/* Left: File Explorer */}
        <div className="hidden lg:flex lg:col-span-3 flex-col border-r border-border bg-surface p-3">
          <div className="text-xs font-mono font-medium text-muted mb-2.5 px-2">
            Files (4)
          </div>
          <ul className="space-y-1 font-mono">
            <li className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-muted">
              <i className="ri-file-code-line text-sm" />
              <span className="truncate">src/server.js</span>
            </li>
            <li className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] bg-raised text-text border border-border">
              <i className="ri-javascript-line text-primary text-sm" />
              <span className="truncate font-medium">src/auth.js</span>
            </li>
            <li className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-muted">
              <i className="ri-file-list-2-line text-sm" />
              <span className="truncate">src/routes.js</span>
            </li>
            <li className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-muted">
              <i className="ri-braces-line text-sm" />
              <span className="truncate">package.json</span>
            </li>
          </ul>
        </div>

        {/* Center: Monaco Editor Tabs + Code + Status Bar */}
        <div className="lg:col-span-5 flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-bg">
          {/* Open Tabs */}
          <div className="flex items-center border-b border-border bg-surface font-mono overflow-x-auto">
            <div className="relative flex items-center gap-2 px-3.5 py-2 border-r border-border bg-bg text-text shrink-0">
              <span className="absolute inset-x-0 top-0 h-[2px] bg-primary" aria-hidden="true" />
              <i className="ri-javascript-line text-primary text-xs" />
              <span>src/auth.js</span>
            </div>
            <div className="flex items-center gap-2 px-3.5 py-2 border-r border-border text-muted shrink-0">
              <i className="ri-file-list-2-line text-xs" />
              <span>src/routes.js</span>
            </div>
            <div className="ml-auto px-3 py-2 text-xs text-success shrink-0">
              Saved
            </div>
          </div>

          {/* Code Pane */}
          <div className="p-3.5 font-mono text-xs leading-relaxed text-text overflow-x-auto flex-1">
            {codeLines.map((line) => (
              <div
                key={line.num}
                className={`flex items-start px-1.5 rounded-[4px] ${
                  line.num === 8 ? 'bg-surface' : ''
                }`}
              >
                <span className="w-7 shrink-0 text-right pr-3 select-none text-muted tabular-nums">
                  {line.num}
                </span>
                <pre className="whitespace-pre font-mono flex-1">
                  {line.content}
                  {line.num === 8 && (
                    <span className="ml-1 inline-flex items-center rounded-[4px] bg-primary px-1.5 py-0 text-xs font-medium text-primary-fg">
                      maya
                    </span>
                  )}
                </pre>
              </div>
            ))}
          </div>

          {/* Editor Status Bar */}
          <div className="flex items-center justify-between border-t border-border bg-surface px-3.5 py-1.5 font-mono text-xs text-muted">
            <span>JavaScript · UTF-8</span>
            <span>Ln 8, Col 24</span>
          </div>
        </div>

        {/* Right: Room Chat + Friday AI 2.0 */}
        <div className="lg:col-span-4 flex flex-col bg-surface">
          {/* AI & Chat Tabs */}
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="font-medium text-text">Friday AI &amp; Room Chat</span>
            <span className="rounded-full border border-border bg-raised px-2 py-0.5 font-mono text-xs text-muted">
              SSE Stream
            </span>
          </div>

          <div className="flex-1 p-3.5 space-y-3 bg-bg">
            <div className="flex justify-end">
              <div className="rounded-[10px] border border-border bg-raised px-3 py-2 text-xs text-text max-w-[90%]">
                <span className="font-mono text-primary">@friday</span> verify token revocation check in auth.js
              </div>
            </div>

            <div className="rounded-[10px] border border-primary bg-primary-tint p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between font-mono">
                <span className="font-medium text-primary">Friday AI</span>
                <span className="text-muted">src/auth.js:L8-9</span>
              </div>
              <p className="text-text leading-relaxed">
                Line 8 checks Redis before <code className="font-mono text-primary">jwt.verify</code> runs. Add an error handler if Redis times out so requests fail closed.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 font-mono text-xs text-text">
                  Insert
                </span>
                <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 font-mono text-xs text-text">
                  Preview Diff
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-border bg-surface p-2.5 flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted truncate">
              Message or @friday...
            </span>
            <span className="rounded-[6px] bg-primary px-2.5 py-1 text-xs font-medium text-primary-fg shrink-0">
              Send
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductMockup;
