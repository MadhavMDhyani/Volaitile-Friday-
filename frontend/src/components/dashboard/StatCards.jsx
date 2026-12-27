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
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
      <div className="tile rounded-[10px] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-mono text-muted">Total Projects</span>
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-raised text-primary">
            <i className="ri-folder-3-line text-sm" />
          </div>
        </div>
        <div className="font-mono text-2xl font-medium tracking-tight text-text tabular-nums">
          {totalProjects}
        </div>
        <p className="mt-1 text-xs text-muted">Active developer workspaces</p>
      </div>

      <div className="tile rounded-[10px] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-mono text-muted">Ownership</span>
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-raised text-text">
            <i className="ri-shield-user-line text-sm" />
          </div>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-2xl font-medium tracking-tight text-text tabular-nums">{ownedCount}</span>
          <span className="text-xs font-mono text-muted tabular-nums">/ {totalProjects} owned</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-raised">
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${ownedPercent}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted tabular-nums">{ownedCount} owned · {memberCount} shared</p>
      </div>

      <div className="tile rounded-[10px] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-mono text-muted">Codebase</span>
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-raised text-text">
            <i className="ri-code-box-line text-sm" />
          </div>
        </div>
        {projectStats.loading ? (
          <div className="space-y-1.5">
            <Skeleton width="50%" height="24px" />
            <Skeleton width="70%" height="12px" />
          </div>
        ) : (
          <>
            <div className="font-mono text-2xl font-medium tracking-tight text-text tabular-nums">
              {projectStats.totalFiles.toLocaleString()}{' '}
              <span className="text-sm font-normal text-muted">files</span>
            </div>
            <p className="mt-1 font-mono text-xs text-muted tabular-nums">
              {projectStats.totalLines.toLocaleString()} lines of code
            </p>
          </>
        )}
      </div>

      <div className="tile rounded-[10px] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-mono text-muted">Collaborators</span>
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-raised text-primary">
            <i className="ri-team-line text-sm" />
          </div>
        </div>
        <div className="font-mono text-2xl font-medium tracking-tight text-text tabular-nums">
          {uniqueCollaborators.size}
        </div>
        <p className="mt-1 text-xs text-muted tabular-nums">
          {uniqueCollaborators.size === 1 ? 'Peer collaborator' : 'Peer collaborators across projects'}
        </p>
      </div>
    </div>
  );
};

export default StatCards;
