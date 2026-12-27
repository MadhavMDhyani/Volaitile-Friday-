import { useState, useContext } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import axios from '../config/axios';
import { UserContext } from '../context/user.context';
import getErrorMessage from '../utils/getErrorMessage';
import { getOAuthErrorMessage } from '../utils/oauth';
import Button from '../components/Button';
import Logo from '../components/Logo';
import OAuthButtons from '../components/OAuthButtons';

export const Login = () => {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState(() => {
    const oauthErr = searchParams.get('error');
    return oauthErr ? getOAuthErrorMessage(oauthErr) : '';
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useContext(UserContext);

  const from = location.state?.from?.pathname || '/dashboard';

  async function submitHandler(e) {
    e.preventDefault();
    if (!email.trim() || !password) return;

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const response = await axios.post('/users/login', {
        email: email.trim(),
        password,
      });

      login(response.data.token, response.data.user);
      navigate(from, { replace: true });
    } catch (error) {
      console.error('Login error:', error);
      setErrorMessage(getErrorMessage(error, 'Invalid email or password.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg px-4 py-8 sm:px-8 sm:py-12 text-text flex items-center justify-center font-sans">
      <div className="w-full max-w-4xl">
        <div className="grid w-full overflow-hidden rounded-[10px] border border-border bg-surface md:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col justify-between p-6 sm:p-10 border-b md:border-b-0 md:border-r border-border bg-raised">
            <div>
              <Logo size="md" to="/" />

              <div className="mt-8">
                <h1 className="text-2xl font-medium leading-snug tracking-tight text-text">
                  Developer workspace for shared projects.
                </h1>
                <p className="mt-3 text-base leading-relaxed text-muted">
                  Sign in to open your projects, edit files together in real time, and ask Friday AI.
                </p>
              </div>

              <ul className="mt-8 space-y-2.5 text-sm text-muted">
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Cloud file explorer with synchronized Monaco editor</span>
                </li>
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Friday AI chat, code review, and multi-file edits</span>
                </li>
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Team room chat and member access controls</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 rounded-[6px] border border-border bg-surface p-3 text-xs text-muted font-mono">
              Authenticated with JWT sessions and project-level access checks.
            </div>
          </div>

          <div className="flex flex-col justify-center p-6 sm:p-10">
            <div className="mb-6">
              <h2 className="text-2xl font-medium tracking-tight text-text">
                Sign in to workspace
              </h2>
              <p className="mt-1 text-sm text-muted">
                Enter your credentials to continue.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                aria-live="polite"
                className="mb-5 flex items-start gap-2.5 rounded-[6px] border border-danger-border bg-danger-bg p-3 text-xs text-danger"
              >
                <i className="ri-error-warning-line text-base leading-none mt-0.5" />
                <div className="flex-1">
                  <p className="font-medium">Sign in error</p>
                  <p className="mt-0.5 text-text">{errorMessage}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMessage('')}
                  className="text-danger hover:text-text p-0.5 focus-ring rounded-[4px]"
                  aria-label="Dismiss error"
                >
                  <i className="ri-close-line text-sm" />
                </button>
              </div>
            )}

            <form onSubmit={submitHandler} className="space-y-4" noValidate>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted" htmlFor="email">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full tile-input px-3.5 py-2.5 text-sm text-text placeholder:text-muted transition-colors duration-150 focus-ring"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-xs font-medium text-muted" htmlFor="password">
                    Password
                  </label>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full tile-input pl-3.5 pr-10 py-2.5 text-sm text-text placeholder:text-muted transition-colors duration-150 focus-ring"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted hover:text-text transition-colors focus-ring rounded-[6px]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <i className={showPassword ? 'ri-eye-off-line text-base' : 'ri-eye-line text-base'} />
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  loading={isSubmitting}
                >
                  Sign in
                </Button>
              </div>
            </form>

            <div className="mt-4">
              <OAuthButtons onError={setErrorMessage} disabled={isSubmitting} />
            </div>

            <div className="mt-6 border-t border-border pt-4 text-center text-sm text-muted">
              Don&apos;t have an account?{' '}
              <Link to="/register" className="font-medium text-primary hover:underline focus-ring rounded-[4px]">
                Create one now
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
