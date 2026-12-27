import { Link } from 'react-router-dom';
import ProductMockup from './ProductMockup';

export const Hero = () => {
  return (
    <section className="relative pt-24 pb-8 sm:pt-28 sm:pb-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-text leading-[1.08] max-w-4xl mx-auto">
          Code together.{' '}
          <span className="block sm:inline">Ask Friday.{' '}</span>
          <span className="marker-highlight">Ship faster.</span>
        </h1>

        <p className="mt-4 text-base text-muted max-w-2xl mx-auto leading-relaxed">
          Real-time project workspaces with a cloud file editor, live team chat, and a context-aware AI assistant in one place.
        </p>

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
          <Link
            to="/register"
            className="w-full sm:w-auto h-11 px-7 inline-flex items-center justify-center rounded-[6px] text-sm font-medium bg-primary text-primary-fg hover:bg-primary-hover transition-colors focus-ring"
          >
            Get started free
            <i className="ri-arrow-right-line ml-1.5 text-base" />
          </Link>

          <Link
            to="/features"
            className="w-full sm:w-auto h-11 px-6 inline-flex items-center justify-center rounded-[6px] text-sm font-medium text-text border border-border bg-surface hover:border-border-strong transition-colors focus-ring"
          >
            Explore features
          </Link>
        </div>

        <div className="mt-8">
          <ProductMockup />
        </div>
      </div>
    </section>
  );
};

export default Hero;
