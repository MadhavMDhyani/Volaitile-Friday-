import { lazy, Suspense, useContext, useEffect } from 'react';
import { BrowserRouter, Route, Routes, Navigate, Link, useLocation } from 'react-router-dom';
import { UserContext } from '../context/user.context';
import PageTransition from '../components/PageTransition';
import Skeleton from '../components/Skeleton';
import Button from '../components/Button';
import ScrollToTop from '../components/ScrollToTop';
import DesktopOnlyGuard from '../components/DesktopOnlyGuard';
import { LIGHT_PALETTE, DARK_PALETTE } from '../config/palette';

const Home = lazy(() => import('../screens/Home'));
const Dashboard = lazy(() => import('../screens/Dashboard'));
const Login = lazy(() => import('../screens/Login'));
const Register = lazy(() => import('../screens/Register'));
const OAuthCallback = lazy(() => import('../screens/OAuthCallback'));
const Project = lazy(() => import('../screens/project'));
const Landing = lazy(() => import('../screens/Landing'));

const PUBLIC_LIGHT_ROUTES = new Set([
  '/welcome',
  '/about',
  '/features',
  '/how-it-works',
  '/why-friday',
  '/faq',
  '/login',
  '/register',
  '/oauth/callback',
]);

const ThemeController = () => {
  const { pathname } = useLocation();
  const { user, loading } = useContext(UserContext);

  useEffect(() => {
    const isLightRoute =
      PUBLIC_LIGHT_ROUTES.has(pathname) || (pathname === '/' && !loading && !user);
    const root = document.documentElement;
    if (isLightRoute) {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = isLightRoute ? LIGHT_PALETTE.bg : DARK_PALETTE.bg;
    }
  }, [pathname, user, loading]);

  return null;
};

const ScreenFallback = () => (
  <div className="flex min-h-screen w-full flex-col bg-bg p-6 text-text">
    <div className="flex h-12 items-center justify-between border-b border-border pb-3">
      <Skeleton width="120px" height="20px" />
      <Skeleton width="32px" height="32px" rounded="rounded-md" />
    </div>
    <div className="mt-8 space-y-4">
      <Skeleton width="40%" height="28px" />
      <Skeleton width="60%" height="16px" />
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton height="160px" rounded="rounded-[6px]" />
        <Skeleton height="160px" rounded="rounded-[6px]" />
        <Skeleton height="160px" rounded="rounded-[6px]" />
      </div>
    </div>
  </div>
);

const NotFoundPage = () => (
  <div className="flex min-h-screen w-full flex-col items-center justify-center bg-bg px-4 text-center text-text font-sans">
    <div className="tile max-w-md w-full p-8 flex flex-col items-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-md border border-border bg-raised text-primary">
        <i className="ri-compass-3-line text-2xl" />
      </div>
      <h1 className="text-xl font-medium tracking-tight text-text sm:text-2xl">
        Page Not Found
      </h1>
      <p className="mt-2 max-w-xs text-sm text-muted leading-relaxed">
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
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-bg px-4 text-center text-text font-sans">
        <div className="tile max-w-md w-full p-8 flex flex-col items-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-md border border-danger-border bg-danger-bg text-danger">
            <i className="ri-wifi-off-line text-2xl" />
          </div>
          <h2 className="text-lg font-medium tracking-tight text-text">Server Unreachable</h2>
          <p className="mt-2 max-w-xs text-sm text-muted leading-relaxed">{serverError}</p>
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

const RootRoute = () => {
  const { user, loading } = useContext(UserContext);
  if (loading) return <ScreenFallback />;
  if (user) return <Home />;
  return <Landing />;
};

export const AppRoutes = () => {
  return (
    <BrowserRouter>
      <ThemeController />
      <ScrollToTop />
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
            <Route path="/oauth/callback" element={<OAuthCallback />} />
            <Route
              path="/project/:projectId"
              element={
                <ProtectedRoute>
                  <DesktopOnlyGuard>
                    <Project />
                  </DesktopOnlyGuard>
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </PageTransition>
    </BrowserRouter>
  );
};

export default AppRoutes;
