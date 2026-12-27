import { useEffect, useState, useContext } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { UserContext } from '../context/user.context';
import { exchangeOAuthCodeOnce, getOAuthErrorMessage } from '../utils/oauth';
import getErrorMessage from '../utils/getErrorMessage';
import Logo from '../components/Logo';
import Button from '../components/Button';

export const OAuthCallback = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useContext(UserContext);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    const errorCode = searchParams.get('error');
    const code = searchParams.get('code');

    if (errorCode) {
      queueMicrotask(() => {
        if (active) setErrorMessage(getOAuthErrorMessage(errorCode));
      });
      return () => {
        active = false;
      };
    }

    if (!code) {
      queueMicrotask(() => {
        if (active) setErrorMessage('Missing OAuth authorization code. Please sign in again.');
      });
      return () => {
        active = false;
      };
    }

    exchangeOAuthCodeOnce(code)
      .then((data) => {
        if (!active) return;
        if (!data?.token || !data?.user) {
          setErrorMessage('Received an incomplete sign-in response from the server.');
          return;
        }
        login(data.token, data.user);
        navigate('/dashboard', { replace: true });
      })
      .catch((err) => {
        if (!active) return;
        setErrorMessage(
          getErrorMessage(err, 'Could not complete sign-in. Please try again.')
        );
      });

    return () => {
      active = false;
    };
  }, [login, navigate, searchParams]);

  return (
    <div className="min-h-screen bg-bg px-4 py-8 text-text flex items-center justify-center font-sans">
      <div className="w-full max-w-md rounded-[10px] border border-border bg-surface p-8 text-center">
        <div className="mb-6 flex justify-center">
          <Logo size="md" to="/" />
        </div>

        {errorMessage ? (
          <>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-[10px] border border-danger-border bg-danger-bg text-danger">
              <i className="ri-error-warning-line text-2xl" />
            </div>
            <h1 className="text-xl font-medium tracking-tight text-text">
              Sign-in failed
            </h1>
            <p className="mt-2 text-sm text-muted leading-relaxed">{errorMessage}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/login">
                <Button variant="primary" size="sm">
                  Back to sign in
                </Button>
              </Link>
              <Link to="/">
                <Button variant="secondary" size="sm">
                  Home
                </Button>
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-[10px] border border-border bg-raised text-primary">
              <i className="ri-loader-4-line animate-spin text-2xl" />
            </div>
            <h1 className="text-xl font-medium tracking-tight text-text">
              Completing sign-in
            </h1>
            <p className="mt-2 text-sm text-muted leading-relaxed">
              Verifying your session and opening your dashboard...
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default OAuthCallback;
