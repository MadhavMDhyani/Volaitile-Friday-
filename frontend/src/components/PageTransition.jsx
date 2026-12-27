import { useLocation } from 'react-router-dom';

const LANDING_ROUTES = new Set([
  '/',
  '/welcome',
  '/about',
  '/features',
  '/how-it-works',
  '/why-friday',
  '/faq',
]);

export const PageTransition = ({ children, className = '' }) => {
  const location = useLocation();
  const transitionKey = LANDING_ROUTES.has(location.pathname) ? '/landing' : location.pathname;

  return (
    <div key={transitionKey} className={`animate-fade-up ${className}`}>
      {children}
    </div>
  );
};

export default PageTransition;
