import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Logo from './Logo';
import Button from './Button';
import { DESKTOP_MIN_WIDTH } from '../utils/platform';
import { DARK_PALETTE } from '../config/palette';

export const DesktopOnlyGuard = ({ children }) => {
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : DESKTOP_MIN_WIDTH
  );
  const navigate = useNavigate();

  useEffect(() => {
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (viewportWidth >= DESKTOP_MIN_WIDTH) {
    return children;
  }

  return (
    <div
      className="min-h-screen w-full bg-bg text-text flex items-center justify-center p-6 font-sans"
      role="region"
      aria-label="Desktop compatibility notice"
    >
      <div className="w-full max-w-md rounded-[10px] border border-border bg-surface p-7 text-center">
        <div className="mb-6 flex justify-center">
          <Logo size="md" to={null} />
        </div>

        {/* Simple Laptop SVG Illustration */}
        <div className="mx-auto mb-5 flex h-24 w-32 items-center justify-center rounded-[10px] border border-border bg-bg p-3">
          <svg
            viewBox="0 0 120 84"
            className="h-full w-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect
              x="16"
              y="8"
              width="88"
              height="54"
              rx="6"
              fill={DARK_PALETTE.surface}
              stroke={DARK_PALETTE.border}
              strokeWidth="2"
            />
            <rect x="24" y="18" width="18" height="3" rx="1.5" fill={DARK_PALETTE.primary} />
            <rect x="46" y="18" width="28" height="3" rx="1.5" fill={DARK_PALETTE.muted} />
            <rect x="24" y="27" width="38" height="3" rx="1.5" fill={DARK_PALETTE.highlight} />
            <rect x="24" y="36" width="52" height="3" rx="1.5" fill={DARK_PALETTE.border} />
            <rect x="24" y="45" width="24" height="3" rx="1.5" fill={DARK_PALETTE.primary} />
            <rect x="52" y="45" width="22" height="3" rx="1.5" fill={DARK_PALETTE.border} />
            <path
              d="M6 66H114C115.657 66 117 67.3431 117 69C117 72.3137 114.314 75 111 75H9C5.68629 75 3 72.3137 3 69C3 67.3431 4.34315 66 6 66Z"
              fill={DARK_PALETTE.raised}
              stroke={DARK_PALETTE.border}
              strokeWidth="2"
            />
            <rect x="48" y="66" width="24" height="3" rx="1.5" fill={DARK_PALETTE.primary} />
          </svg>
        </div>

        <h1 className="text-xl font-medium tracking-tight text-text">
          Desktop Workspace Only
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-muted">
          Volaitile Friday is designed for desktop development environments. Please open this workspace on a laptop or desktop for the complete experience.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs font-mono text-muted">
          <span className="rounded-full border border-border bg-raised px-2.5 py-0.5">
            Windows
          </span>
          <span className="rounded-full border border-border bg-raised px-2.5 py-0.5">
            macOS
          </span>
          <span className="rounded-full border border-border bg-raised px-2.5 py-0.5">
            Linux
          </span>
        </div>

        <p className="mt-3 font-mono text-xs text-muted">
          Minimum viewport width: {DESKTOP_MIN_WIDTH}px (current: {viewportWidth}px)
        </p>

        <div className="mt-6 flex justify-center">
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/')}
            icon={<i className="ri-arrow-left-line text-xs" />}
          >
            Return to Landing Page
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DesktopOnlyGuard;
