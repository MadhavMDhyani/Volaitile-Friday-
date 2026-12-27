import { Link } from 'react-router-dom';

export const FeaturesShowcase = () => {
  return (
    <section id="features" className="scroll-mt-20 border-t border-border bg-surface py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-20 sm:space-y-24">
        <div className="max-w-2xl">
          <h2 className="font-title font-bold text-3xl sm:text-4xl tracking-tight text-text leading-tight">
            Built for shared coding sessions
          </h2>
          <p className="mt-3 text-base text-muted leading-relaxed">
            Keep your editor, teammates, and AI tools in the same project window so fixes go straight into files.
          </p>
        </div>

        {/* 1. Real-time Monaco + Yjs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-title font-semibold text-2xl tracking-tight text-text">
              Edit the same file without overwriting each other
            </h3>
            <p className="text-base text-muted leading-relaxed">
              Open multiple project files in Monaco tabs, see peer cursors and selections update live via Yjs and Hocuspocus, and recover unsaved drafts automatically if your connection drops.
            </p>
            <ul className="space-y-2 text-sm text-text font-mono">
              <li className="flex items-center gap-2">
                <i className="ri-check-line text-primary text-base" />
                <span>Multi-tab Monaco editor with syntax highlighting &amp; minimap</span>
              </li>
              <li className="flex items-center gap-2">
                <i className="ri-check-line text-primary text-base" />
                <span>Debounced autosave to MongoDB with local draft recovery</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-7">
            <div className="theme-dark rounded-[10px] border border-border bg-bg text-text overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2 font-mono text-xs">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-[6px] bg-bg border border-border text-text">
                    server.js
                  </span>
                  <span className="px-2.5 py-1 text-muted">
                    routes.js
                  </span>
                </div>
                <span className="rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-xs text-success">
                  Synced · 2 editing
                </span>
              </div>
              <div className="p-4 font-mono text-xs leading-relaxed space-y-1 overflow-x-auto">
                <div className="flex">
                  <span className="w-7 text-right pr-3 text-muted select-none">12</span>
                  <span><span className="text-primary">app.post</span>(&apos;/ai/chat/stream&apos;, authUser, streamChat);</span>
                </div>
                <div className="flex bg-surface rounded-[4px]">
                  <span className="w-7 text-right pr-3 text-muted select-none">13</span>
                  <span>
                    <span className="text-primary">app.post</span>(&apos;/ai/apply-edits&apos;, authUser, applyEdits);
                    <span className="ml-2 rounded-[4px] bg-primary px-1.5 py-0 text-xs text-primary-fg">
                      alex
                    </span>
                  </span>
                </div>
                <div className="flex">
                  <span className="w-7 text-right pr-3 text-muted select-none">14</span>
                  <span>server.listen(process.env.PORT || 3000);</span>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border bg-surface px-4 py-1.5 font-mono text-xs text-muted">
                <span>Ctrl+S Save · Ctrl+P Command Palette</span>
                <span>JavaScript · Tab Size 2</span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Project-aware Friday AI 2.0 streaming */}
        <div id="about" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="theme-dark rounded-[10px] border border-border bg-bg text-text overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-text">
                  <span>Friday AI 2.0</span>
                  <span className="rounded-full border border-border bg-raised px-2 py-0.5 font-mono text-xs text-muted">
                    gemini-3.8-flash
                  </span>
                </div>
                <span className="rounded-[6px] border border-danger-border bg-danger-bg px-2 py-0.5 font-mono text-xs text-danger">
                  Stop
                </span>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted">
                  <span>Context read:</span>
                  <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 text-text">
                    src/auth.js:L1-18
                  </span>
                  <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 text-text">
                    src/routes.js:L4-22
                  </span>
                </div>

                <div className="rounded-[10px] border border-border bg-surface p-3.5 space-y-2">
                  <p className="text-text leading-relaxed">
                    Every <code className="font-mono text-primary">/projects/:projectId</code> route enforces <code className="font-mono text-primary">requireProjectMember</code> before accessing files or Hocuspocus rooms.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 font-mono">
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-0.5 text-text">Explain selection</span>
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-0.5 text-text">Refactor</span>
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-0.5 text-text">Generate tests</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
            <h3 className="font-title font-semibold text-2xl tracking-tight text-text">
              Ask questions across your project files
            </h3>
            <p className="text-base text-muted leading-relaxed">
              Friday indexes your workspace files, routes, and imports—while skipping secrets like <code className="font-mono text-sm">.env</code>—so you get answers grounded in exact filenames and line numbers, streamed token by token.
            </p>
            <ul className="space-y-2 text-sm text-text font-mono">
              <li className="flex items-center gap-2">
                <i className="ri-check-line text-primary text-base" />
                <span>Real Gemini SSE streaming with AbortController cancel</span>
              </li>
              <li className="flex items-center gap-2">
                <i className="ri-check-line text-primary text-base" />
                <span>Automatic model fallback and built-in offline engine</span>
              </li>
            </ul>
          </div>
        </div>

        {/* 3. Structured Review & Safe Multi-File Diff */}
        <div id="why-friday" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-title font-semibold text-2xl tracking-tight text-text">
              Approve every diff before a file changes
            </h3>
            <p className="text-base text-muted leading-relaxed">
              Run structured reviews grouped by file and severity, click any finding to jump to its verified line, or plan multi-file changes with per-file Accept, Reject, and concurrent-edit checks.
            </p>
            <div className="pt-2">
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline focus-ring rounded-[6px]"
              >
                <span>Create a workspace and try a review</span>
                <i className="ri-arrow-right-line text-sm" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="theme-dark rounded-[10px] border border-border bg-bg text-text overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-danger-border bg-danger-bg px-2 py-0.5 text-danger">
                    High · Ln 14
                  </span>
                  <span className="text-text">Multi-File Plan (2 files)</span>
                </div>
                <span className="text-muted">baseHash verified</span>
              </div>
              <div className="p-4 space-y-2.5 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-border bg-surface px-3 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-full border border-success-border bg-success-bg px-2 py-0.5 text-success">
                      CREATE
                    </span>
                    <span className="text-text truncate">src/logger.js</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-1 text-text">Diff</span>
                    <span className="rounded-[6px] bg-primary px-2 py-1 text-primary-fg font-medium">Accepted</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-border bg-surface px-3 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-full border border-border bg-primary-tint px-2 py-0.5 text-primary">
                      EDIT
                    </span>
                    <span className="text-text truncate">src/app.js</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-1 text-text">Diff</span>
                    <span className="rounded-[6px] border border-border bg-raised px-2 py-1 text-muted">Reject</span>
                    <span className="rounded-[6px] bg-primary px-2 py-1 text-primary-fg font-medium">Apply (2)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default FeaturesShowcase;
