import { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserContext } from '../context/user.context';
import axios from '../config/axios';
import getErrorMessage from '../utils/getErrorMessage';
import Button from '../components/Button';
import Logo from '../components/Logo';
import OAuthButtons from '../components/OAuthButtons';

export const Register = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login } = useContext(UserContext);
  const navigate = useNavigate();

  const getPasswordStrength = (pwd) => {
    if (!pwd) return { label: '', percent: 0 };
    let score = 0;
    if (pwd.length >= 8) score += 25;
    if (pwd.length >= 12) score += 25;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 25;
    if (/[0-9]/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score += 25;

    if (score <= 25) return { label: 'Weak', percent: 25 };
    if (score <= 50) return { label: 'Fair', percent: 50 };
    if (score <= 75) return { label: 'Good', percent: 75 };
    return { label: 'Strong', percent: 100 };
  };

  const strength = getPasswordStrength(password);

  async function submitHandler(e) {
    e.preventDefault();
    if (!email.trim() || !password) return;

    if (password.length < 8 || password.length > 72) {
      setErrorMessage('Password must be between 8 and 72 characters long.');
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const response = await axios.post('/users/register', {
        email: email.trim(),
        password,
      });

      login(response.data.token, response.data.user);
      navigate('/dashboard');
    } catch (error) {
      console.error('Registration error:', error);
      setErrorMessage(getErrorMessage(error, 'Failed to create account. Please try again.'));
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
                  Create an account to start collaborating.
                </h1>
                <p className="mt-3 text-base leading-relaxed text-muted">
                  Set up your developer profile to create workspaces, invite teammates, and run code reviews.
                </p>
              </div>

              <ul className="mt-8 space-y-2.5 text-sm text-muted">
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Projects seeded with README.md, index.js, and package.json</span>
                </li>
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Code generation, structured reviews, and multi-file diffs</span>
                </li>
                <li className="flex items-center gap-2">
                  <i className="ri-check-line text-primary text-base" />
                  <span>Owner permissions and collaborator management</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 rounded-[6px] border border-border bg-surface p-3 text-xs text-muted font-mono">
              Passwords are hashed with bcrypt before storage.
            </div>
          </div>

          <div className="flex flex-col justify-center p-6 sm:p-10">
            <div className="mb-6">
              <h2 className="text-2xl font-medium tracking-tight text-text">
                Create your account
              </h2>
              <p className="mt-1 text-sm text-muted">
                Enter your details to initialize your workspace.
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
                  <p className="font-medium">Registration error</p>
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
                  placeholder="developer@company.com"
                  className="w-full tile-input px-3.5 py-2.5 text-sm text-text placeholder:text-muted transition-colors duration-150 focus-ring"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-xs font-medium text-muted" htmlFor="password">
                    Password
                  </label>
                  <span className="text-xs text-muted">8–72 characters</span>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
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

                {password && (
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between text-xs text-muted">
                      <span>Strength:</span>
                      <span className="font-mono text-text">{strength.label}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-raised overflow-hidden">
                      <div
                        className="h-full bg-primary transition-[width] duration-200"
                        style={{ width: `${strength.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  loading={isSubmitting}
                >
                  Create account
                </Button>
              </div>
            </form>

            <div className="mt-4">
              <OAuthButtons onError={setErrorMessage} disabled={isSubmitting} />
            </div>

            <div className="mt-6 border-t border-border pt-4 text-center text-sm text-muted">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-primary hover:underline focus-ring rounded-[4px]">
                Sign in here
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
