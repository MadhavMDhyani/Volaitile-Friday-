import { useState, useEffect } from 'react';
import axios from '../../config/axios';

export const SystemStatusChip = () => {
  const [status, setStatus] = useState('checking'); // 'checking' | 'waking' | 'normal' | 'degraded'

  useEffect(() => {
    let active = true;
    let timer = null;

    const checkHealth = async () => {
      try {
        const res = await axios.get('/health/ready');
        if (!active) return;
        if (res.status === 200) {
          setStatus('normal');
        } else {
          handleFailure();
        }
      } catch {
        if (!active) return;
        handleFailure();
      }
    };

    const handleFailure = () => {
      setStatus('waking');
      timer = setTimeout(async () => {
        try {
          const res = await axios.get('/health/ready');
          if (!active) return;
          if (res.status === 200) {
            setStatus('normal');
          } else {
            setStatus('degraded');
          }
        } catch {
          if (!active) return;
          setStatus('degraded');
        }
      }, 3000);
    };

    checkHealth();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (status === 'checking' || status === 'waking') {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-mono text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-muted" />
        {status === 'waking' ? 'Waking up...' : 'Checking health...'}
      </div>
    );
  }

  if (status === 'normal') {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-xs font-mono text-success"
        title="All system components and datastores are healthy"
        aria-label="System status: All systems normal"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-success" />
        <span className="hidden sm:inline">All systems normal</span>
        <span className="sm:hidden">Normal</span>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-warning-bg px-2.5 py-0.5 text-xs font-mono text-warning"
      title="System running with degraded dependencies"
      aria-label="System status: Degraded"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-warning" />
      Degraded
    </div>
  );
};

export default SystemStatusChip;
