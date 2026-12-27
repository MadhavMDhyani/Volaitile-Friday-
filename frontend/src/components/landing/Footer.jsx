import { Link } from 'react-router-dom';
import Logo from '../Logo';

export const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-bg py-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-3">
            <Logo size="sm" to="/" />
            <span className="text-muted">&middot;</span>
            <span className="text-muted">&copy; {currentYear} Volaitile Friday</span>
          </div>

          <nav
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted"
            aria-label="Footer navigation"
          >
            <Link to="/features" className="hover:text-text transition-colors">
              Features
            </Link>
            <Link to="/how-it-works" className="hover:text-text transition-colors">
              How it works
            </Link>
            <Link to="/faq" className="hover:text-text transition-colors">
              FAQ
            </Link>
            <Link to="/login" className="hover:text-text transition-colors">
              Log in
            </Link>
            <Link to="/register" className="text-primary font-medium hover:underline">
              Get started
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
