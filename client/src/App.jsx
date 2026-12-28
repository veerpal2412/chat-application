import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';

/* ═══════════════════════════════════════════════════════════════════
   LAZY PAGES — all three so initial JS bundle stays tiny
   ═══════════════════════════════════════════════════════════════════ */
const HomePage = lazy(() => import('./pages/HomePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

/* ═══════════════════════════════════════════════════════════════════
   ERROR BOUNDARY (top-level)
   ═══════════════════════════════════════════════════════════════════ */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[AppErrorBoundary]', error, info);
  }
  handleReload = () => window.location.reload();
  handleBack = () => window.history.back();

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black p-6">
          <div className="max-w-md w-full rounded-2xl border-2 border-red-500/40 bg-white/[0.03] backdrop-blur-2xl p-8 text-center text-gray-200">
            <p className="text-5xl mb-4">💥</p>
            <h1 className="text-lg font-semibold text-red-400 mb-2">
              Something broke
            </h1>
            <p className="text-sm text-gray-400 mb-6">
              An unexpected error crashed the app. Your data is safe.
            </p>
            {import.meta.env.DEV && this.state.error && (
              <pre className="text-left text-[11px] text-red-300 bg-black/40 border border-red-500/20 rounded-md p-3 mb-4 overflow-auto max-h-40">
                {this.state.error.message}
              </pre>
            )}
            <div className="flex gap-2">
              <button
                onClick={this.handleBack}
                className="flex-1 py-2.5 text-sm border border-gray-600 rounded-md text-gray-300 hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                Go back
              </button>
              <button
                onClick={this.handleReload}
                className="flex-1 py-2.5 text-sm bg-gradient-to-r from-emerald-400 to-teal-500 text-white font-medium rounded-md hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-emerald-300"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ═══════════════════════════════════════════════════════════════════
   ROUTE GUARDS
   ═══════════════════════════════════════════════════════════════════ */
const ProtectedRoute = ({ children }) => {
  const { authUser, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoader />;
  if (!authUser) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
};

const PublicRoute = ({ children }) => {
  const { authUser, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoader />;
  if (authUser) {
    const from = location.state?.from?.pathname || '/';
    return <Navigate to={from} replace />;
  }
  return children;
};

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */

/* Save scroll per pathname, restore when returning. */
const ScrollManager = () => {
  const { pathname } = useLocation();
  const positions = useRef(new Map());

  useEffect(() => {
    // Restore on mount/nav
    const saved = positions.current.get(pathname);
    if (typeof saved === 'number') {
      window.scrollTo({ top: saved, behavior: 'auto' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    // Save on unmount (next nav)
    return () => {
      positions.current.set(pathname, window.scrollY);
    };
  }, [pathname]);

  return null;
};

/* Per-route document titles. */
const ROUTE_TITLES = {
  '/': 'Messages',
  '/login': 'Sign in',
  '/profile': 'Profile · Settings',
};

const TitleManager = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const base = ROUTE_TITLES[pathname] || 'Chat App';
    document.title = base;
  }, [pathname]);

  return null;
};

/* Move keyboard focus to the main region after each navigation. */
const FocusManager = () => {
  const { pathname } = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Defer to let page paint
    const t = setTimeout(() => {
      document.getElementById('main-content')?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [pathname]);

  return null;
};

/* Top progress bar; driven by route change + Suspense fallback usage. */
const RouteProgress = ({ active }) => {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (active) {
      setVisible(true);
      setProgress(15);
      const t1 = setTimeout(() => setProgress(45), 200);
      const t2 = setTimeout(() => setProgress(75), 600);
      const t3 = setTimeout(() => setProgress(90), 1200);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    } else {
      setProgress(100);
      const hide = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 350);
      return () => clearTimeout(hide);
    }
  }, [active]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-0.5 z-[100] pointer-events-none"
    >
      <div
        className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-[width] duration-300 ease-out shadow-[0_0_8px_rgba(16,185,129,0.8)]"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   FALLBACKS
   ═══════════════════════════════════════════════════════════════════ */
const AuthLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black">
    <div className="flex flex-col items-center gap-3">
      <div className="w-10 h-10 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
      <p className="text-emerald-300/80 text-sm">Checking your session…</p>
    </div>
  </div>
);

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black">
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
      <p className="text-emerald-300/70 text-xs">Loading…</p>
    </div>
  </div>
);

const NotFound = () => {
  const { authUser } = useAuth();

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black text-center p-6 focus:outline-none"
    >
      <p className="text-7xl sm:text-8xl font-bold text-emerald-400 drop-shadow-lg">
        404
      </p>
      <p className="text-gray-300 mt-2 text-sm sm:text-base">Page not found</p>
      <p className="text-gray-500 text-xs mt-1">
        The link may be broken or the page may have been removed.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
        <Link
          to="/"
          className="px-5 py-2 rounded-full bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 text-white text-sm font-medium hover:opacity-90 transition focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          {authUser ? 'Back to chats' : 'Go home'}
        </Link>

        {authUser && (
          <Link
            to="/profile"
            className="px-5 py-2 rounded-full border border-gray-600 text-gray-300 text-sm hover:border-emerald-500/60 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Profile
          </Link>
        )}

        {!authUser && (
          <Link
            to="/login"
            className="px-5 py-2 rounded-full border border-gray-600 text-gray-300 text-sm hover:border-emerald-500/60 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Sign in
          </Link>
        )}

        <button
          type="button"
          onClick={() => window.history.back()}
          className="px-5 py-2 rounded-full border border-gray-600 text-gray-300 text-sm hover:border-emerald-500/60 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Previous page
        </button>
      </div>
    </main>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   GLOBAL ERROR CAPTURE
   ═══════════════════════════════════════════════════════════════════ */
const GlobalErrorHandler = () => {
  useEffect(() => {
    const onRejection = (e) => {
      // Silent on AbortError (common with fetch cancellation)
      if (e?.reason?.name === 'AbortError') return;
      console.error('[unhandledrejection]', e.reason);
    };

    const onError = (e) => {
      console.error('[window.onerror]', e.error || e.message);
    };

    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);

    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
  }, []);

  return null;
};

/* ═══════════════════════════════════════════════════════════════════
   SKIP TO CONTENT (accessibility)
   ═══════════════════════════════════════════════════════════════════ */
const SkipToContent = () => (
  <a
    href="#main-content"
    className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-4 focus:py-2 focus:bg-emerald-500 focus:text-white focus:rounded-md focus:text-sm focus:font-medium"
  >
    Skip to content
  </a>
);

/* ═══════════════════════════════════════════════════════════════════
   ROUTE TRANSITION WRAPPER
   ═══════════════════════════════════════════════════════════════════ */
const RouteFade = ({ children }) => (
  <div className="animate-[fadeIn_150ms_ease-out] motion-reduce:animate-none">
    {children}
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   APP
   ═══════════════════════════════════════════════════════════════════ */
const App = () => {
  const [isRouteLoading, setIsRouteLoading] = useState(false);
  const location = useLocation();

  /* Route change → brief progress bar */
  useEffect(() => {
    setIsRouteLoading(true);
    const t = setTimeout(() => setIsRouteLoading(false), 250);
    return () => clearTimeout(t);
  }, [location.pathname]);

  /* Global keyboard: Cmd/Ctrl+Shift+? opens shortcuts (future hook) */
  // Kept minimal here; HomePage handles in-app shortcuts.

  return (
    <AppErrorBoundary>
      <div className="min-h-screen bg-[url('./assets/bgImage.svg')] bg-cover bg-center bg-no-repeat bg-fixed relative">

        {/* Global utilities */}
        <SkipToContent />
        <RouteProgress active={isRouteLoading} />
        <ScrollManager />
        <TitleManager />
        <FocusManager />
        <GlobalErrorHandler />

        {/* Toaster — always mounted, outside route tree */}
        <Toaster
          position="top-center"
          gutter={8}
          toastOptions={{
            duration: 3500,
            style: {
              background: 'rgba(6, 78, 59, 0.92)',
              color: '#ecfdf5',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              backdropFilter: 'blur(8px)',
              borderRadius: '0.75rem',
              padding: '10px 14px',
              fontSize: '0.875rem',
            },
            success: {
              iconTheme: { primary: '#10b981', secondary: '#ecfdf5' },
            },
            error: {
              style: {
                background: 'rgba(127, 29, 29, 0.92)',
                border: '1px solid rgba(239, 68, 68, 0.5)',
              },
              iconTheme: { primary: '#ef4444', secondary: '#fff' },
            },
          }}
        />

        {/* Routes */}
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <RouteFade>
                    <HomePage />
                  </RouteFade>
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <RouteFade>
                    <ProfilePage />
                  </RouteFade>
                </ProtectedRoute>
              }
            />
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <RouteFade>
                    <LoginPage />
                  </RouteFade>
                </PublicRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </div>
    </AppErrorBoundary>
  );
};

export default App;