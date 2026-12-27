import Skeleton from '../Skeleton';
import Button from '../Button';

export const StatCards = ({
  projects = [],
  loadingProjects = false,
  projectStats = { totalFiles: 0, totalLines: 0, loading: false },
  currentUserId,
  error = '',
  onRetry,
}) => {
  if (loadingProjects) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="tile flex flex-col justify-between rounded-[10px] p-4 h-28"
          >
            <div className="flex items-center justify-between">
              <Skeleton width="45%" height="14px" />
              <Skeleton width="28px" height="28px" rounded="rounded-[6px]" />
            </div>
            <Skeleton width="60%" height="24px" />
            <Skeleton width="80%" height="12px" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between rounded-[10px] border border-danger-border bg-danger-bg p-4 text-xs text-danger">
        <div className="flex items-center gap-2">
          <i className="ri-error-warning-line text-base" />
          <span>{error}</span>
        </div>
        {onRetry && (
          <Button variant="secondary" size="xs" onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  const totalProjects = projects.length;
  let ownedCount = 0;
  const uniqueCollaborators = new Set();

  projects.forEach((proj) => {
    const ownerId = proj.owner?._id ? proj.owner._id.toString() : proj.owner?.toString();
    if (ownerId && currentUserId && ownerId === currentUserId) {
      ownedCount++;
    }
    if (Array.isArray(proj.users)) {
      proj.users.forEach((u) => {
        const uId = u?._id ? u._id.toString() : u?.toString();
        if (uId && uId !== currentUserId) {
          uniqueCollaborators.add(uId);
        }
      });
    }
  });

  const memberCount = Math.max(0, totalProjects - ownedCount);
  const ownedPercent = totalProjects > 0 ? Math.round((ownedCount / totalProjects) * 100) : 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 border border-border rounded-[10px] bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
      <div className="p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-mono text-muted">Total Projects</span>
          <i className="ri-folder-3-line text-sm text-primary" />
        </div>
        <div className="font-mono text-xl sm:text-2xl font-medium tracking-tight text-text tabular-nums">
          {totalProjects}
        </div>
        <p className="mt-1 text-xs text-muted">Developer workspaces</p>
      </div>

      <div className="p-4 border-l border-border lg:border-l-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-mono text-muted">Ownership</span>
          <i className="ri-shield-user-line text-sm text-text" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xl sm:text-2xl font-medium tracking-tight text-text tabular-nums">{ownedCount}</span>
          <span className="text-xs font-mono text-muted tabular-nums">/ {totalProjects} owned</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-raised">
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${ownedPercent}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted tabular-nums">{ownedCount} owned · {memberCount} shared</p>
      </div>

      <div className="p-4 border-t lg:border-t-0 border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-mono text-muted">Codebase</span>
          <i className="ri-code-box-line text-sm text-text" />
        </div>
        {projectStats.loading ? (
          <div className="space-y-1.5">
            <Skeleton width="50%" height="24px" />
            <Skeleton width="70%" height="12px" />
          </div>
        ) : (
          <>
            <div className="font-mono text-xl sm:text-2xl font-medium tracking-tight text-text tabular-nums">
              {projectStats.totalFiles.toLocaleString()}{' '}
              <span className="text-sm font-normal text-muted">files</span>
            </div>
            <p className="mt-1 font-mono text-xs text-muted tabular-nums">
              {projectStats.totalLines.toLocaleString()} lines
            </p>
          </>
        )}
      </div>

      <div className="p-4 border-t border-l lg:border-t-0 lg:border-l-0 border-border">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-mono text-muted">Collaborators</span>
          <i className="ri-team-line text-sm text-primary" />
        </div>
        <div className="font-mono text-xl sm:text-2xl font-medium tracking-tight text-text tabular-nums">
          {uniqueCollaborators.size}
        </div>
        <p className="mt-1 text-xs text-muted tabular-nums">
          {uniqueCollaborators.size === 1 ? 'Peer collaborator' : 'Peer collaborators'}
        </p>
      </div>
    </div>
  );
};

export default StatCards;
