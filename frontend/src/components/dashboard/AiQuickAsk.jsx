import { useState } from 'react';
import axios from '../../config/axios';
import Button from '../Button';
import getErrorMessage from '../../utils/getErrorMessage';

export const AiQuickAsk = () => {
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleAsk = async (e) => {
    e.preventDefault();
    const prompt = question.trim();
    if (!prompt || isLoading) return;

    setIsLoading(true);
    setResult(null);

    try {
      const res = await axios.post('/ai/chat', { message: prompt });
      setResult({
        question: prompt,
        reply: res.data?.reply || 'Assistant response received.',
        source: res.data?.source,
        model: res.data?.model,
        latencyMs: res.data?.latencyMs,
        isRateLimited: false,
      });
      setQuestion('');
    } catch (err) {
      console.error('AI quick ask error:', err);
      const is429 = err.response?.status === 429;
      setResult({
        question: prompt,
        reply: is429
          ? 'AI rate limit reached. Please wait a moment before asking again.'
          : getErrorMessage(err, 'Unable to get AI response.'),
        source: null,
        isRateLimited: is429,
        isError: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyReply = () => {
    if (result?.reply) {
      navigator.clipboard.writeText(result.reply);
    }
  };

  return (
    <div className="flex flex-col rounded-[10px] tile p-4 text-xs font-sans">
      <div className="flex items-center justify-between border-b border-border pb-3 mb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-primary text-primary-fg font-mono font-medium text-xs">
            AI
          </span>
          <h3 className="font-medium text-sm text-text tracking-tight">
            Friday AI Quick Ask
          </h3>
        </div>
        <span className="text-xs font-mono text-muted">
          Gemini
        </span>
      </div>

      <form onSubmit={handleAsk} className="relative flex items-center">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a technical question, debug snippet, or explain a concept..."
          className="w-full rounded-[6px] tile-input pl-3.5 pr-20 py-2.5 text-xs text-text placeholder:text-muted transition-colors"
          maxLength={1000}
          disabled={isLoading}
          aria-label="Ask Friday AI"
        />

        <div className="absolute right-1.5">
          <Button
            type="submit"
            variant="primary"
            size="xs"
            disabled={!question.trim() || isLoading}
            loading={isLoading}
            icon={<i className="ri-send-plane-fill text-xs" />}
            aria-label="Send question to Friday AI"
          >
            Ask
          </Button>
        </div>
      </form>

      {isLoading && (
        <div className="mt-3 flex items-center gap-2.5 rounded-[10px] border border-border bg-raised p-3 text-xs text-muted">
          <span className="font-mono text-xs text-primary">
            Friday AI is thinking...
          </span>
        </div>
      )}

      {result && !isLoading && (
        <div
          className={`mt-3 rounded-[10px] border p-3.5 animate-fade-in text-xs ${
            result.isError
              ? result.isRateLimited
                ? 'border-warning-border bg-warning-bg text-warning'
                : 'border-danger-border bg-danger-bg text-danger'
              : 'border-border bg-raised text-text'
          }`}
        >
          <div className="flex items-center justify-between border-b border-border pb-2 mb-2.5 font-mono text-xs">
            <span className="truncate max-w-[200px] text-muted italic">
              &quot;{result.question}&quot;
            </span>

            <div className="flex items-center gap-2 shrink-0">
              {result.source && (
                <span
                  className="rounded-full border border-border bg-surface px-2 py-0.5 text-text cursor-default font-mono text-xs"
                  title={result.latencyMs ? `Latency: ${result.latencyMs}ms` : undefined}
                >
                  {result.source === 'gemini' ? (result.model || 'Gemini AI') : 'Offline Engine'}
                </span>
              )}
              {!result.isError && (
                <button
                  type="button"
                  onClick={handleCopyReply}
                  className="text-muted hover:text-text transition-colors focus-ring rounded-[6px] p-1"
                  title="Copy AI response"
                  aria-label="Copy AI response"
                >
                  <i className="ri-file-copy-line text-xs" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setResult(null)}
                className="text-muted hover:text-text transition-colors focus-ring rounded-[6px] p-1"
                title="Dismiss response"
                aria-label="Dismiss AI response"
              >
                <i className="ri-close-line text-xs" />
              </button>
            </div>
          </div>

          <p className="whitespace-pre-wrap leading-relaxed text-text">
            {result.reply}
          </p>
        </div>
      )}
    </div>
  );
};

export default AiQuickAsk;
