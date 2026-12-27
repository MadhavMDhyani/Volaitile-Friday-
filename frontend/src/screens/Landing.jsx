import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import LandingNav from '../components/landing/LandingNav';
import Hero from '../components/landing/Hero';
import FeaturesShowcase from '../components/landing/FeaturesShowcase';
import HowItWorks from '../components/landing/HowItWorks';
import FAQ from '../components/landing/FAQ';
import Footer from '../components/landing/Footer';
import usePageMeta from '../hooks/usePageMeta';

const ROUTE_SECTION_MAP = {
  '/features': {
    id: 'features',
    title: 'Features | Volaitile Friday',
    description:
      'Edit code together in Monaco with Yjs, stream project-aware answers from Friday AI, and approve multi-file diffs.',
  },
  '/how-it-works': {
    id: 'how-it-works',
    title: 'How it works | Volaitile Friday',
    description:
      'Create a project workspace, invite collaborators by email, and edit or review code together.',
  },
  '/faq': {
    id: 'faq',
    title: 'FAQ | Volaitile Friday',
    description:
      'Answers about real-time editing, Friday AI context retrieval, JWT/Redis security, and Docker Compose self-hosting.',
  },
  '/about': {
    id: 'about',
    title: 'About | Volaitile Friday',
    description:
      'How Volaitile Friday indexes project files and brings Monaco, room chat, and Friday AI together.',
  },
  '/why-friday': {
    id: 'why-friday',
    title: 'Why Friday | Volaitile Friday',
    description:
      'Review findings with verified lines and approve every multi-file diff before writing to your repository.',
  },
};

const DEFAULT_META = {
  title: 'Volaitile Friday — Edit together, ask Friday, ship from one workspace.',
  description:
    'Collaborative developer workspace with Monaco Editor, Yjs sync, live room chat, and Friday AI.',
};

export const Landing = () => {
  const location = useLocation();
  const matched = ROUTE_SECTION_MAP[location.pathname];

  usePageMeta(matched || DEFAULT_META);

  useEffect(() => {
    if (!matched?.id) return;
    let cancelled = false;
    const scrollToSection = () => {
      if (cancelled) return;
      const el = document.getElementById(matched.id);
      if (el) {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    };
    const rafId = requestAnimationFrame(scrollToSection);
    const timer = setTimeout(scrollToSection, 80);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [matched]);

  return (
    <div className="min-h-screen w-full bg-bg text-text flex flex-col font-sans text-base">
      <LandingNav />
      <main id="main-content" className="flex-1">
        <Hero />
        <FeaturesShowcase />
        <HowItWorks />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
};

export default Landing;
