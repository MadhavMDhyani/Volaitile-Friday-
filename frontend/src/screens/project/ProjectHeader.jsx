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
    <header className="border-b border-border bg-surface shrink-0 z-30 select-none">
      <div className="flex h-12 items-center justify-between px-4">
        <div className="flex items-center gap-3 min-w-0 flex-1 mr-4">
          <Link
            to="/dashboard"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-border bg-raised text-muted hover:text-text hover:border-border-strong transition-colors focus-ring"
            title="Return to Dashboard"
            aria-label="Return to Dashboard"
          >
            <i className="ri-arrow-left-line text-base" />
          </Link>

          <div className="h-4 w-[1px] bg-border shrink-0" />

          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono font-medium text-sm text-text tracking-tight truncate">
              {project?.name || 'Project Workspace'}
            </span>

            {isOwner && (
              <span className="shrink-0 inline-flex items-center rounded-full border border-border bg-primary-tint px-2 py-0.5 text-xs font-mono text-primary">
                Owner
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {onToggleChat && (
            <Button
              variant={isChatOpen ? 'secondary' : 'ghost'}
              size="xs"
              onClick={onToggleChat}
              icon={<i className="ri-chat-3-line text-xs text-primary" />}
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
            <span className="font-mono text-xs tabular-nums bg-raised px-1.5 py-0.5 rounded-full text-text">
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
