import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const LANDING_SECTION_PATHS = new Set([
  '/features',
  '/how-it-works',
  '/faq',
  '/about',
  '/why-friday',
]);

export const ScrollToTop = () => {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const id = hash.replace(/^#/, '');
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'auto' });
        return;
      }
    }
    if (LANDING_SECTION_PATHS.has(pathname)) {
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
};

export default ScrollToTop;
