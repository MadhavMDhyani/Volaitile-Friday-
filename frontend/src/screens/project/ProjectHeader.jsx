import { Link } from 'react-router-dom';
import AccountMenu from '../../components/AccountMenu';
import Button from '../../components/Button';

export const ProjectHeader = ({
  project,
  isOwner,
  isChatOpen = true,
  onToggleChat,
  onOpenMembers,
}) => {
  return (
    <header className="border-b border-white/[0.08] bg-surface shrink-0 z-30 select-none">
      <div className="flex h-12 items-center justify-between px-4">
        {/* Left: Back Link & Project Name */}
        <div className="flex items-center gap-3 min-w-0 flex-1 mr-4">
          <Link
            to="/dashboard"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-text-muted hover:text-white hover:border-primary/40 transition-all focus-ring"
            title="Return to Dashboard"
            aria-label="Return to Dashboard"
          >
            <i className="ri-arrow-left-line text-base" />
          </Link>

          <div className="h-4 w-[1px] bg-white/[0.1] shrink-0" />

          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono font-semibold text-sm text-white tracking-wide truncate">
              {project?.name || 'Project Workspace'}
            </span>

            {isOwner && (
              <span className="shrink-0 inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-mono text-primary">
                Owner
              </span>
            )}
          </div>
        </div>

        {/* Right: Desktop Workspace Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          {onToggleChat && (
            <Button
              variant={isChatOpen ? 'secondary' : 'ghost'}
              size="xs"
              onClick={onToggleChat}
              icon={<i className="ri-chat-3-line text-xs text-accent" />}
              title={isChatOpen ? 'Hide Collaboration Panel' : 'Show Collaboration Panel'}
              aria-label={isChatOpen ? 'Hide collaboration panel' : 'Show collaboration panel'}
              aria-pressed={isChatOpen}
              className="h-8"
            >
              <span>Team Chat</span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="xs"
            onClick={onOpenMembers}
            icon={<i className="ri-group-line text-xs" />}
            title="View project members"
            aria-label="View project members"
            className="h-8"
          >
            <span>Members</span>
            <span className="font-mono text-[10px] tabular-nums bg-white/[0.08] px-1.5 py-0.5 rounded-full text-white/80">
              {project?.users?.length || 1}
            </span>
          </Button>

          <AccountMenu />
        </div>
      </div>
    </header>
  );
};

export default ProjectHeader;
