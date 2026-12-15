import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Logo from './Logo';
import Button from './Button';
import { DESKTOP_MIN_WIDTH } from '../utils/platform';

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
      className="min-h-screen w-full bg-bg text-white flex items-center justify-center p-6 font-sans"
      role="region"
      aria-label="Desktop compatibility notice"
    >
      <div className="w-full max-w-md rounded-3xl border border-glass-border bg-surface/90 p-7 text-center modal-shadow backdrop-blur-xl animate-fade-up">
        <div className="mb-6 flex justify-center">
          <Logo size="md" to={null} />
        </div>

        {/* Simple Laptop SVG Illustration */}
        <div className="mx-auto mb-5 flex h-24 w-32 items-center justify-center rounded-2xl border border-white/[0.1] bg-bg/90 p-3 shadow-tile">
          <svg
            viewBox="0 0 120 84"
            className="h-full w-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Laptop Lid / Screen */}
            <rect
              x="16"
              y="8"
              width="88"
              height="54"
              rx="6"
              fill="#0C0C0C"
              stroke="rgba(255,255,255,0.24)"
              strokeWidth="2"
            />
            {/* Code Lines inside Screen */}
            <rect x="24" y="18" width="18" height="3" rx="1.5" fill="#33BC65" />
            <rect x="46" y="18" width="28" height="3" rx="1.5" fill="rgba(255,255,255,0.22)" />
            <rect x="24" y="27" width="38" height="3" rx="1.5" fill="#12DCEF" />
            <rect x="24" y="36" width="52" height="3" rx="1.5" fill="rgba(255,255,255,0.16)" />
            <rect x="24" y="45" width="24" height="3" rx="1.5" fill="#5DFFD9" />
            <rect x="52" y="45" width="22" height="3" rx="1.5" fill="rgba(255,255,255,0.18)" />
            {/* Laptop Base */}
            <path
              d="M6 66H114C115.657 66 117 67.3431 117 69C117 72.3137 114.314 75 111 75H9C5.68629 75 3 72.3137 3 69C3 67.3431 4.34315 66 6 66Z"
              fill="#121212"
              stroke="rgba(255,255,255,0.24)"
              strokeWidth="2"
            />
            {/* Trackpad notch */}
            <rect x="48" y="66" width="24" height="3" rx="1.5" fill="#33BC65" fillOpacity="0.65" />
          </svg>
        </div>

        <h1 className="text-xl font-medium tracking-tight text-white">
          Desktop Workspace Only
        </h1>

        <p className="mt-3 text-xs leading-relaxed text-text-secondary">
          Volaitile Friday is designed for desktop development environments. Please open this workspace on a laptop or desktop for the complete experience.
        </p>

        {/* Supported Desktop Platforms */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-text-muted">
          <span className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1">
            Windows
          </span>
          <span className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1">
            macOS
          </span>
          <span className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1">
            Linux
          </span>
        </div>

        <p className="mt-3 font-mono text-[10px] text-text-faint">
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
