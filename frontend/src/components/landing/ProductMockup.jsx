import { useEffect, useState, useRef } from 'react';

export const ProductMockup = () => {
  const [isPaused, setIsPaused] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    // Visibility API pause
    const handleVisibility = () => {
      setIsPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // IntersectionObserver pause when offscreen
    let observer;
    const node = containerRef.current;
    if (typeof window !== 'undefined' && 'IntersectionObserver' in window && node) {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            setIsPaused(!entry.isIntersecting);
          });
        },
        { threshold: 0.1 }
      );
      observer.observe(node);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (observer && node) {
        observer.unobserve(node);
      }
    };
  }, []);

  const floatingAnimStyle = isPaused ? { animationPlayState: 'paused' } : undefined;

  const codeLines = [
    { num: 1, content: <> <span className="text-primary">import</span> jwt <span className="text-primary">from</span> <span className="text-muted">&apos;jsonwebtoken&apos;</span>;</> },
    { num: 2, content: <> <span className="text-primary">import</span> redisService <span className="text-primary">from</span> <span className="text-muted">&apos;../service/redis.service.js&apos;</span>;</> },
    { num: 3, content: <>&nbsp;</> },
    { num: 4, content: <> <span className="text-primary">export const</span> <span className="text-text">authUser</span> = <span className="text-primary">async</span> (req, res, next) =&gt; &#123;</> },
    { num: 5, content: <>   <span className="text-primary">try</span> &#123;</> },
    { num: 6, content: <>     <span className="text-primary">const</span> token = extractToken(req);</> },
    { num: 7, content: <>     <span className="text-primary">if</span> (!token) <span className="text-primary">return</span> res.status(<span className="text-muted">401</span>).json(&#123; error: <span className="text-muted">&apos;Unauthorized&apos;</span> &#125;);</> },
    { num: 8, content: <>&nbsp;</> },
    { num: 9, content: <>     <span className="text-primary">const</span> isBlacklisted = <span className="text-primary">await</span> redisService.get(token);</> },
    { num: 10, content: <>     <span className="text-primary">if</span> (isBlacklisted) <span className="text-primary">return</span> res.status(<span className="text-muted">401</span>).json(&#123; error: <span className="text-muted">&apos;Unauthorized&apos;</span> &#125;);</> },
    { num: 11, content: <>&nbsp;</> },
    { num: 12, content: <>     req.user = jwt.verify(token, process.env.JWT_SECRET);</> },
    { num: 13, content: <>     <span className="text-primary">return</span> next();</> },
    { num: 14, content: <>   &#125; <span className="text-primary">catch</span> (err) &#123;</> },
    { num: 15, content: <>     <span className="text-primary">return</span> res.status(<span className="text-muted">401</span>).json(&#123; error: <span className="text-muted">&apos;Unauthorized&apos;</span> &#125;);</> },
    { num: 16, content: <>   &#125;</> },
    { num: 17, content: <> &#125;;</> },
  ];

  return (
    <div ref={containerRef} className="relative mx-auto w-full max-w-5xl text-left">
      {/* Floating Pill: Online Presence (Top-left, non-overlapping with top-right chip) */}
      <div
        className="absolute -top-3.5 left-4 sm:left-8 z-20 flex items-center gap-2 rounded-full tile px-3 py-1 text-[10px] sm:text-[11px] font-mono text-text border border-border shadow-[0_12px_24px_var(--scrim)] max-w-[calc(100%-2rem)]"
        style={{
          transform: 'translateY(0)',
          ...floatingAnimStyle,
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_8px_var(--glow)]" />
        <span className="text-muted">Room Presence:</span>
        <span className="text-text font-medium tabular-nums">2 online</span>
      </div>

      {/* Floating Pill: Cloud Sync Status (Bottom-right, stays within mobile viewport) */}
      <div
        className="absolute -bottom-3.5 right-4 sm:right-8 z-20 flex items-center gap-2 rounded-full tile px-3 py-1 text-[10px] sm:text-[11px] font-mono text-text border border-border shadow-[0_12px_24px_var(--scrim)] max-w-[calc(100%-2rem)]"
        style={{
          transform: 'translateY(0)',
          ...floatingAnimStyle,
        }}
      >
        <i className="ri-check-line text-muted text-xs" />
        <span className="text-muted">Status:</span>
        <span className="text-muted font-medium">Saved to Cloud</span>
      </div>

      {/* tile Window Container */}
      <div className="relative rounded-2xl tile border border-border overflow-hidden shadow-[0_32px_64px_-16px_var(--scrim),0_0_40px_var(--border)]">
        {/* Window Title Bar */}
        <div className="flex h-11 items-center justify-between border-b border-border bg-raised/90 px-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="h-3 w-3 rounded-full bg-primary/90" />
              <span className="h-3 w-3 rounded-full bg-accent/80" />
              <span className="h-3 w-3 rounded-full bg-glow/70" />
            </div>
            <span className="ml-3 font-mono text-xs text-muted flex items-center gap-1.5 truncate">
              <i className="ri-folder-3-line text-primary text-xs shrink-0" />
              <span className="truncate">volaitile-friday / auth-service</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-md border border-border bg-raised px-2 py-0.5 text-[10px] font-mono text-muted">
              Friday AI &middot; Auto
            </span>
          </div>
        </div>

        {/* Window Content: 3-Column Desktop IDE Layout */}
        <div className="grid grid-cols-12 h-[316px] max-h-[316px] bg-page/95 text-xs overflow-hidden">
          {/* Column 1: File Tree */}
          <div className="flex col-span-3 flex-col border-r border-border bg-page/85 p-3 select-none">
            <div className="text-[10px] font-mono uppercase tracking-wider text-muted mb-2 px-1 flex items-center justify-between">
              <span>EXPLORER</span>
              <span className="text-[9px] text-muted tabular-nums">4 files</span>
            </div>
            <ul className="space-y-1 font-mono text-[11px]">
              <li className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-muted hover:text-text hover:bg-raised cursor-pointer">
                <i className="ri-folder-line text-primary/70" />
                <span>routes/</span>
              </li>
              <li className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-muted hover:text-text hover:bg-raised cursor-pointer pl-4">
                <i className="ri-file-code-line text-primary/90" />
                <span>ai.routes.js</span>
              </li>
              <li className="flex items-center justify-between px-2 py-1.5 rounded-lg tile text-primary font-semibold border-primary/40">
                <div className="flex items-center gap-2 min-w-0">
                  <i className="ri-file-code-line text-primary" />
                  <span className="truncate">auth.middleware.js</span>
                </div>
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              </li>
              <li className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-muted hover:text-text hover:bg-raised cursor-pointer">
                <i className="ri-markdown-line text-primary-hover/80" />
                <span>README.md</span>
              </li>
            </ul>
          </div>

          {/* Column 2: Code Editor */}
          <div className="flex col-span-5 flex-col border-r border-border bg-surface/95 min-h-0">
            <div className="flex h-8 items-center justify-between border-b border-border bg-raised/90 px-3 text-[11px] font-mono shrink-0">
              <span className="text-text flex items-center gap-1.5">
                <i className="ri-javascript-line text-primary-hover" />
                auth.middleware.js
              </span>
              <span className="text-[10px] text-muted flex items-center gap-1">
                <i className="ri-check-line" /> Saved
              </span>
            </div>
            <div className="p-3 font-mono text-[11px] leading-relaxed text-muted overflow-auto select-none flex-1">
              <div className="space-y-0.5">
                {codeLines.map((line) => (
                  <div key={line.num} className="flex items-start">
                    <span className="w-7 shrink-0 text-right pr-3 select-none text-muted font-mono tabular-nums">
                      {line.num}
                    </span>
                    <span className="flex-1 whitespace-pre">
                      {line.content}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Column 3: Live Chat with Friday AI */}
          <div className="flex col-span-4 flex-col bg-surface/90 p-3 select-none min-h-0 justify-between">
            <div>
              <div className="flex h-8 items-center justify-between border-b border-border pb-2 text-[11px] font-mono">
                <span className="text-text flex items-center gap-1.5 font-semibold">
                  <i className="ri-chat-3-line text-primary" />
                  Room Chat
                </span>
                <span className="text-[10px] text-muted">Socket.IO Live</span>
              </div>

              <div className="py-3 space-y-3 overflow-y-auto max-h-[260px] md:max-h-none">
                {/* User message */}
                <div className="flex flex-col items-end">
                  <span className="text-[10px] font-mono text-muted mb-1">dev@company.com</span>
                  <div className="rounded-2xl border border-glass-border bg-glass-bg px-3 py-2 text-[11px] text-text">
                    @friday check our JWT blacklist lookup in auth.middleware.js
                  </div>
                </div>

                {/* Friday AI response */}
                <div className="flex flex-col items-start">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-primary mb-1 font-medium">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_6px_var(--glow)]" />
                    Friday AI &middot; Auto
                  </span>
                  <div className="rounded-2xl border border-primary/20 bg-primary/5 px-3 py-2 text-[11px] text-muted leading-relaxed">
                    The Redis check is secure! Token invalidation operates in O(1) time. Remember to set a matching TTL on the blacklist key to prevent stale keys.
                  </div>
                </div>
              </div>
            </div>

            {/* Composer */}
            <div className="pt-2 border-t border-border mt-2">
              <div className="flex items-center gap-2 rounded-xl tile-input px-3 py-1.5">
                <input
                  type="text"
                  readOnly
                  value="Type a message or @friday..."
                  className="w-full bg-transparent text-[11px] text-muted outline-none"
                  aria-label="Mock chat message input"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  className="h-6 w-6 rounded-lg bg-primary text-primary-fg flex items-center justify-center text-xs"
                  aria-label="Mock send"
                >
                  <i className="ri-send-plane-2-fill text-[10px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductMockup;

