import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from '../../config/axios';
import getErrorMessage from '../../utils/getErrorMessage';
import Button from '../Button';
import Skeleton from '../Skeleton';

export const RecentActivity = () => {
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const navigate = useNavigate();

  const fetchActivity = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await axios.get('/dashboard/activity?limit=10');
      setActivity(res.data?.activity || []);
    } catch (err) {
      console.error('Fetch activity error:', err);
      setError(getErrorMessage(err, 'Failed to load recent activity.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    axios
      .get('/dashboard/activity?limit=10')
      .then((res) => {
        if (!ignore) {
          setActivity(res.data?.activity || []);
          setError('');
        }
      })
      .catch((err) => {
        if (!ignore) {
          console.error('Fetch activity error:', err);
          setError(getErrorMessage(err, 'Failed to load recent activity.'));
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  return (
    <div className="flex flex-col rounded-[10px] tile p-4 sm:p-5 text-xs font-sans">
      <div className="flex items-center justify-between border-b border-border pb-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-border bg-raised text-primary">
            <i className="ri-history-line text-xs" />
          </div>
          <h3 className="font-medium text-sm text-text tracking-tight">
            Recent Activity
          </h3>
        </div>
        <button
          type="button"
          onClick={fetchActivity}
          className="text-muted hover:text-text p-1 rounded-[6px] hover:bg-raised focus-ring transition-colors"
          title="Refresh activity"
          aria-label="Refresh recent activity"
        >
          <i className="ri-refresh-line text-xs" />
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="space-y-1.5 p-2.5 rounded-[10px] border border-border bg-raised">
              <div className="flex items-center justify-between">
                <Skeleton width="40%" height="12px" />
                <Skeleton width="20%" height="12px" />
              </div>
              <Skeleton width="90%" height="14px" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-[10px] border border-danger-border bg-danger-bg p-3 text-danger">
          <div className="flex items-center gap-2">
            <i className="ri-error-warning-line text-sm" />
            <p>{error}</p>
          </div>
          <Button variant="secondary" size="xs" onClick={fetchActivity} className="mt-2">
            Retry
          </Button>
        </div>
      ) : activity.length > 0 ? (
        <div className="space-y-2 overflow-y-auto max-h-[380px] pr-0.5">
          {activity.map((item) => {
            const isAi = item.isAi;
            const senderName = isAi ? 'Friday AI' : item.sender?.email || 'Collaborator';
            const projectName = item.project?.name || 'Workspace';
            const projectId = item.project?._id;
            const timeStr = item.createdAt
              ? new Date(item.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';

            return (
              <div
                key={item._id}
                onClick={() => {
                  if (projectId) navigate(`/project/${projectId}`);
                }}
                className="group flex flex-col gap-1.5 rounded-[10px] border border-border bg-raised p-3 cursor-pointer transition-colors duration-150 hover:border-border-strong focus-ring"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (projectId) navigate(`/project/${projectId}`);
                  }
                }}
                aria-label={`Open project ${projectName}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-muted">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="rounded-full bg-surface border border-border px-2 py-0.5 text-text truncate max-w-[120px]">
                      {projectName}
                    </span>
                    <span>·</span>
                    <span className="truncate text-muted">
                      {isAi && (
                        <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                      {senderName}
                    </span>
                  </div>
                  {timeStr && <span className="shrink-0 text-muted">{timeStr}</span>}
                </div>

                <p className="line-clamp-2 text-xs text-muted group-hover:text-text transition-colors leading-relaxed break-words">
                  {item.text}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-8 text-center text-muted">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-raised mb-2 text-primary">
            <i className="ri-chat-voice-line text-lg" />
          </div>
          <p className="text-xs text-text font-medium">No recent activity yet</p>
          <p className="text-xs text-muted mt-1 max-w-[200px]">
            Send a message in any project workspace to view live team updates here.
          </p>
        </div>
      )}
    </div>
  );
};

export default RecentActivity;

