import { lazy, Suspense, useContext } from 'react';
import { BrowserRouter, Route, Routes, Navigate, Link, useLocation } from 'react-router-dom';
import { UserContext } from '../context/user.context';
import PageTransition from '../components/PageTransition';
import Skeleton from '../components/Skeleton';
import Button from '../components/Button';
import ScrollToTop from '../components/ScrollToTop';
import DesktopOnlyGuard from '../components/DesktopOnlyGuard';

// Lazy-load all screens
const Home = lazy(() => import('../screens/Home'));
const Dashboard = lazy(() => import('../screens/Dashboard'));
const Login = lazy(() => import('../screens/Login'));
const Register = lazy(() => import('../screens/Register'));
const Project = lazy(() => import('../screens/project'));
const Landing = lazy(() => import('../screens/Landing'));

const ScreenFallback = () => (
  <div className="flex min-h-screen w-full flex-col bg-transparent p-6 text-white">
    <div className="flex h-12 items-center justify-between border-b border-white/10 pb-3">
      <Skeleton width="120px" height="20px" />
      <Skeleton width="32px" height="32px" rounded="rounded-lg" />
    </div>
    <div className="mt-8 space-y-4">
      <Skeleton width="40%" height="28px" />
      <Skeleton width="60%" height="16px" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-6">
        <Skeleton height="160px" rounded="rounded-2xl" />
        <Skeleton height="160px" rounded="rounded-2xl" />
        <Skeleton height="160px" rounded="rounded-2xl" />
      </div>
    </div>
  </div>
);

const NotFoundPage = () => (
  <div className="flex min-h-screen w-full flex-col items-center justify-center bg-transparent px-4 text-center text-white font-sans">
    <div className="tile rounded-3xl p-8 sm:p-10 max-w-md w-full flex flex-col items-center modal-shadow">
      <div className="flex h-14 w-14 items-center justify-center rounded-full tile mb-4 text-white">
        <i className="ri-compass-3-line text-2xl text-primary" />
      </div>
      <h1 className="text-xl font-medium tracking-tight text-white sm:text-2xl">
        Page Not Found
      </h1>
      <p className="mt-2 max-w-xs text-xs text-[rgba(255,255,255,0.55)] leading-relaxed">
        The requested route or workspace view does not exist.
      </p>
      <Link to="/dashboard" className="mt-6">
        <Button variant="primary" size="sm">
          Return to Dashboard
        </Button>
      </Link>
    </div>
  </div>
);

const ProtectedRoute = ({ children }) => {
  const { user, loading, serverError, retryProfileFetch } = useContext(UserContext);
  const location = useLocation();

  if (loading) return <ScreenFallback />;

  if (serverError) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-transparent px-4 text-center text-white font-sans">
        <div className="tile rounded-3xl p-8 sm:p-10 max-w-md w-full flex flex-col items-center modal-shadow">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-400 mb-4">
            <i className="ri-wifi-off-line text-2xl" />
          </div>
          <h2 className="text-lg font-medium tracking-tight text-white">Server Unreachable</h2>
          <p className="mt-2 max-w-xs text-xs text-[rgba(255,255,255,0.55)] leading-relaxed">{serverError}</p>
          <div className="mt-6">
            <Button variant="primary" size="sm" onClick={retryProfileFetch}>
              Retry Connection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

const GuestRoute = ({ children }) => {
  const { user, loading } = useContext(UserContext);
  if (loading) return <ScreenFallback />;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
};

// Root route: Shows Home when logged in, Landing when guest
const RootRoute = () => {
  const { user, loading } = useContext(UserContext);
  if (loading) return <ScreenFallback />;
  if (user) return <Home />;
  return <Landing />;
};

export const AppRoutes = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <DesktopOnlyGuard>
        <PageTransition>
          <Suspense fallback={<ScreenFallback />}>
            <Routes>
              <Route path="/" element={<RootRoute />} />
              <Route path="/welcome" element={<Landing />} />
              <Route path="/about" element={<Landing />} />
              <Route path="/features" element={<Landing />} />
              <Route path="/how-it-works" element={<Landing />} />
              <Route path="/why-friday" element={<Landing />} />
              <Route path="/faq" element={<Landing />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/login"
                element={
                  <GuestRoute>
                    <Login />
                  </GuestRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <GuestRoute>
                    <Register />
                  </GuestRoute>
                }
              />
              <Route
                path="/project/:projectId"
                element={
                  <ProtectedRoute>
                    <Project />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </PageTransition>
      </DesktopOnlyGuard>
    </BrowserRouter>
  );
};

export default AppRoutes;


