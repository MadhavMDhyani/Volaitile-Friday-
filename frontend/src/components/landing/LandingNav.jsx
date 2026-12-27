import { useState, useContext } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from '../Logo';
import { UserContext } from '../../context/user.context';

export const LandingNav = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useContext(UserContext);
  const location = useLocation();

  const navLinks = [
    { label: 'Features', to: '/features' },
    { label: 'How it works', to: '/how-it-works' },
    { label: 'FAQ', to: '/faq' },
  ];

  const closeMobile = () => setMobileOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Logo size="md" to="/" onClick={closeMobile} />

        {/* Desktop navigation (>= 768px) */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`text-sm font-medium transition-colors focus-ring rounded-[6px] px-1 py-1 ${
                  active ? 'text-primary' : 'text-muted hover:text-text'
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          <div className="h-4 w-[1px] bg-border" aria-hidden="true" />

          {user ? (
            <Link
              to="/dashboard"
              className="h-9 px-4 inline-flex items-center justify-center rounded-[6px] text-sm font-medium bg-primary text-primary-fg hover:bg-primary-hover transition-colors focus-ring"
            >
              Open dashboard
            </Link>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                to="/login"
                className="h-9 px-3 inline-flex items-center justify-center rounded-[6px] text-sm font-medium text-text hover:text-primary transition-colors focus-ring"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="h-9 px-4 inline-flex items-center justify-center rounded-[6px] text-sm font-medium bg-primary text-primary-fg hover:bg-primary-hover transition-colors focus-ring"
              >
                Get started
              </Link>
            </div>
          )}
        </nav>

        {/* Mobile menu button (< 768px) */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-landing-menu"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-border bg-bg text-text hover:border-border-strong focus-ring cursor-pointer"
        >
          <i className={mobileOpen ? 'ri-close-line text-lg' : 'ri-menu-line text-lg'} />
        </button>
      </div>

      {/* Simple mobile menu (< 768px) */}
      {mobileOpen && (
        <nav
          id="mobile-landing-menu"
          aria-label="Mobile navigation"
          className="md:hidden border-t border-border bg-surface px-4 py-4 space-y-2"
        >
          {navLinks.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={closeMobile}
                className={`block rounded-[6px] px-3 py-2.5 text-base font-medium transition-colors ${
                  active ? 'bg-raised text-primary' : 'text-text hover:bg-raised'
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          <div className="pt-2 border-t border-border flex flex-col gap-2">
            {user ? (
              <Link
                to="/dashboard"
                onClick={closeMobile}
                className="w-full h-11 inline-flex items-center justify-center rounded-[6px] text-base font-medium bg-primary text-primary-fg hover:bg-primary-hover"
              >
                Open dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={closeMobile}
                  className="w-full h-11 inline-flex items-center justify-center rounded-[6px] border border-border bg-bg text-base font-medium text-text hover:border-border-strong"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  onClick={closeMobile}
                  className="w-full h-11 inline-flex items-center justify-center rounded-[6px] text-base font-medium bg-primary text-primary-fg hover:bg-primary-hover"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
};

export default LandingNav;
