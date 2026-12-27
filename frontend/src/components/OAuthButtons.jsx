import { useState } from 'react';
import { startOAuthFlow } from '../utils/oauth';

export const OAuthButtons = ({ onError, disabled = false }) => {
  const [activeProvider, setActiveProvider] = useState(null);

  const handleProviderClick = async (provider) => {
    if (disabled || activeProvider) return;
    setActiveProvider(provider);
    onError?.('');

    try {
      await startOAuthFlow(provider);
    } catch (err) {
      setActiveProvider(null);
      onError?.(err?.message || 'Unable to start sign-in. Please try again.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-border" />
        <span className="px-3 text-xs text-muted">or</span>
        <div className="flex-1 border-t border-border" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={disabled || Boolean(activeProvider)}
          onClick={() => handleProviderClick('google')}
          className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-raised hover:border-border-strong transition-colors focus-ring disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
        >
          <i className="ri-google-fill text-base" aria-hidden="true" />
          <span>{activeProvider === 'google' ? 'Redirecting...' : 'Continue with Google'}</span>
        </button>

        <button
          type="button"
          disabled={disabled || Boolean(activeProvider)}
          onClick={() => handleProviderClick('github')}
          className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-border bg-surface px-3 text-sm font-medium text-text hover:bg-raised hover:border-border-strong transition-colors focus-ring disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
        >
          <i className="ri-github-fill text-base" aria-hidden="true" />
          <span>{activeProvider === 'github' ? 'Redirecting...' : 'Continue with GitHub'}</span>
        </button>
      </div>
    </div>
  );
};

export default OAuthButtons;
