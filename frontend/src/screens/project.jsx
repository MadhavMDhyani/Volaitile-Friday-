import { useParams, Link } from 'react-router-dom';
import { useEffect, useState, useContext, useCallback, useRef } from 'react';
import axios from '../config/axios';
import { UserContext } from '../context/user.context';
import getErrorMessage from '../utils/getErrorMessage';
import ProjectHeader from './project/ProjectHeader';
import FilesPanel from './project/FilesPanel';
import ChatPanel from './project/ChatPanel';
import MembersDrawer from './project/MembersDrawer';
import Skeleton from '../components/Skeleton';
import Button from '../components/Button';
import useProjectSocket from '../hooks/useProjectSocket';

const CHAT_WIDTH_KEY = 'vf_chat_panel_width';
const CHAT_OPEN_KEY = 'vf_chat_panel_open';
const MIN_CHAT_WIDTH = 300;
const MAX_CHAT_WIDTH = 560;

export const Project = () => {
  const { projectId } = useParams();
  const { user } = useContext(UserContext);

  const [project, setProject] = useState(null);
  const [fetchStatus, setFetchStatus] = useState('loading'); // 'loading' | 'success' | 'notfound' | 'error'
  const [fetchErrorMsg, setFetchErrorMsg] = useState('');
  const [isMembersDrawerOpen, setIsMembersDrawerOpen] = useState(false);

  const [isChatOpen, setIsChatOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem(CHAT_OPEN_KEY);
    return saved === null ? true : saved === 'true';
  });

  const [chatWidth, setChatWidth] = useState(() => {
    if (typeof window === 'undefined') return 380;
    const saved = Number(localStorage.getItem(CHAT_WIDTH_KEY));
    if (!Number.isNaN(saved) && saved >= MIN_CHAT_WIDTH && saved <= MAX_CHAT_WIDTH) {
      return saved;
    }
    return window.innerWidth >= 1440 ? 420 : 360;
  });

  const [isResizingChat, setIsResizingChat] = useState(false);
  const chatWidthRef = useRef(chatWidth);

  useEffect(() => {
    chatWidthRef.current = chatWidth;
  }, [chatWidth]);

  const handleToggleChat = useCallback(() => {
    setIsChatOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHAT_OPEN_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleStartChatResize = useCallback((e) => {
    e.preventDefault();
    setIsResizingChat(true);
    const startX = e.clientX;
    const startWidth = chatWidthRef.current;

    const handleMouseMove = (moveEvent) => {
      const delta = startX - moveEvent.clientX;
      const nextWidth = Math.max(
        MIN_CHAT_WIDTH,
        Math.min(MAX_CHAT_WIDTH, startWidth + delta)
      );
      setChatWidth(nextWidth);
    };

    const handleMouseUp = () => {
      setIsResizingChat(false);
      try {
        localStorage.setItem(CHAT_WIDTH_KEY, String(chatWidthRef.current));
      } catch {
        // Ignore storage errors
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  // Connect socket only once project has loaded successfully
  const socketControls = useProjectSocket(fetchStatus === 'success' ? projectId : null);

  const fetchProject = useCallback(async () => {
    if (!projectId) return;

    try {
      setFetchStatus('loading');
      setFetchErrorMsg('');
      const res = await axios.get(`/projects/get-project/${projectId}`);
      const loaded = res.data?.project;
      if (!loaded) {
        setFetchStatus('notfound');
        return;
      }
      setProject(loaded);
      setFetchStatus('success');
    } catch (err) {
      console.error('Fetch project error:', err);
      const status = err.response?.status;
      if (status === 404 || status === 400) {
        setFetchStatus('notfound');
      } else {
        setFetchStatus('error');
        setFetchErrorMsg(getErrorMessage(err, 'Failed to load project'));
      }
    }
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;

    let ignore = false;
    axios
      .get(`/projects/get-project/${projectId}`)
      .then((res) => {
        if (ignore) return;
        const loaded = res.data?.project;
        if (!loaded) {
          setFetchStatus('notfound');
          return;
        }
        setProject(loaded);
        setFetchStatus('success');
      })
      .catch((err) => {
        if (ignore) return;
        console.error('Fetch project error:', err);
        const status = err.response?.status;
        if (status === 404 || status === 400) {
          setFetchStatus('notfound');
        } else {
          setFetchStatus('error');
          setFetchErrorMsg(getErrorMessage(err, 'Failed to load project'));
        }
      });

    return () => {
      ignore = true;
    };
  }, [projectId]);

  const handleUpdateMembers = (updatedUsers) => {
    setProject((prev) => (prev ? { ...prev, users: updatedUsers } : prev));
  };

  const isOwner = Boolean(
    project &&
      user?._id &&
      (project.owner?._id ? project.owner._id.toString() : project.owner?.toString()) ===
        user._id.toString()
  );

  // Loading State with Skeletons
  if (fetchStatus === 'loading') {
    return (
      <div className="flex h-screen w-full flex-col bg-bg text-white font-sans">
        <div className="flex h-12 items-center justify-between border-b border-white/[0.08] bg-surface px-4">
          <div className="flex items-center gap-3">
            <Skeleton width="28px" height="28px" rounded="rounded-lg" />
            <Skeleton width="150px" height="18px" />
          </div>
          <Skeleton width="140px" height="28px" rounded="rounded-lg" />
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="w-60 border-r border-white/[0.08] bg-surface p-3 space-y-2">
            <Skeleton width="60%" height="16px" />
            <Skeleton width="100%" height="28px" rounded="rounded-lg" />
            <Skeleton width="100%" height="28px" rounded="rounded-lg" />
            <Skeleton width="100%" height="28px" rounded="rounded-lg" />
          </div>
          <div className="flex-1 bg-bg p-4">
            <Skeleton width="100%" height="100%" rounded="rounded-2xl" />
          </div>
          <div className="w-96 border-l border-white/[0.08] bg-surface p-4 space-y-3">
            <Skeleton width="50%" height="18px" />
            <Skeleton width="100%" height="64px" rounded="rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  // 404 Not Found State
  if (fetchStatus === 'notfound') {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-transparent px-6 text-center text-white font-sans">
        <div className="tile max-w-md w-full p-8 rounded-3xl shadow-tile flex flex-col items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-glass-border bg-glass-bg text-text-muted mb-4 shadow-tile">
            <i className="ri-folder-warning-line text-2xl text-primary" />
          </div>
          <h1 className="text-xl font-medium tracking-tight text-white">
            Project Not Found
          </h1>
          <p className="mt-2 text-xs text-text-muted leading-relaxed">
            Project not found, or you don&apos;t have access.
          </p>
          <Link to="/" className="mt-6">
            <Button variant="primary" size="sm">
              Return to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // Error State with Retry
  if (fetchStatus === 'error') {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-transparent px-6 text-center text-white font-sans">
        <div className="tile max-w-md w-full p-8 rounded-3xl shadow-tile flex flex-col items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary mb-4 shadow-[0_0_24px_rgba(51,188,101,0.25)]">
            <i className="ri-error-warning-line text-2xl" />
          </div>
          <h1 className="text-xl font-medium tracking-tight text-white">
            Unable to Load Workspace
          </h1>
          <p className="mt-2 text-xs text-text-muted leading-relaxed">
            {fetchErrorMsg || 'A network error occurred while retrieving project details.'}
          </p>
          <div className="mt-6 flex gap-3">
            <Button variant="secondary" size="sm" onClick={fetchProject}>
              Retry
            </Button>
            <Link to="/">
              <Button variant="ghost" size="sm">
                Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex h-screen w-full flex-col bg-bg/95 text-white font-sans overflow-hidden ${
        isResizingChat ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Top Desktop Navigation */}
      <ProjectHeader
        project={project}
        isOwner={isOwner}
        isChatOpen={isChatOpen}
        onToggleChat={handleToggleChat}
        onOpenMembers={() => setIsMembersDrawerOpen(true)}
      />

      {/* Main 3-Pane Desktop IDE Split */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left + Center: Explorer & Monaco IDE */}
        <section
          className="flex-1 flex flex-col min-w-0 overflow-hidden"
          aria-label="File explorer and Monaco code editor"
        >
          <FilesPanel
            projectId={projectId}
            projectName={project?.name || 'Project Workspace'}
          />
        </section>

        {/* Right: Resizable Collaboration & Friday AI Chat Panel */}
        {isChatOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize collaboration panel"
              onMouseDown={handleStartChatResize}
              className="w-1 shrink-0 cursor-col-resize bg-white/[0.06] hover:bg-primary/60 active:bg-primary transition-colors"
              title="Drag to resize collaboration panel"
            />
            <section
              style={{ width: `${chatWidth}px` }}
              className="shrink-0 flex flex-col bg-surface overflow-hidden"
              aria-label="Team chat and Friday AI assistant"
            >
              <ChatPanel
                projectId={projectId}
                currentUserId={user?._id?.toString() || ''}
                socketControls={socketControls}
              />
            </section>
          </>
        )}
      </div>

      {/* Members Drawer */}
      <MembersDrawer
        isOpen={isMembersDrawerOpen}
        onClose={() => setIsMembersDrawerOpen(false)}
        project={project}
        currentUserId={user?._id?.toString() || ''}
        onUpdateMembers={handleUpdateMembers}
        onlineUserIds={socketControls.onlineUserIds}
      />
    </div>
  );
};

export default Project;
