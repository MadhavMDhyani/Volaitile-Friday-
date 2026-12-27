import { Link } from 'react-router-dom';
import ProductMockup from './ProductMockup';

export const Hero = () => {
  return (
    <section className="pt-12 pb-16 sm:pt-16 sm:pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl text-left">
          <h1 className="font-title font-bold text-4xl sm:text-5xl lg:text-6xl tracking-tight text-text leading-[1.06]">
            Edit code together, ask{' '}
            <span className="marker-highlight">Friday</span>, and ship from one workspace.
          </h1>

          <p className="mt-5 text-base sm:text-lg text-muted leading-relaxed max-w-2xl">
            Open shared project files in Monaco, talk to teammates in room chat, and run streaming AI reviews or multi-file diffs directly inside your repository.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-5">
            <Link
              to="/register"
              className="h-11 px-6 inline-flex items-center justify-center rounded-[6px] text-base font-medium bg-primary text-primary-fg hover:bg-primary-hover transition-colors focus-ring"
            >
              Get started
            </Link>

            <Link
              to="/features"
              className="inline-flex items-center gap-1.5 text-base font-medium text-text hover:text-primary transition-colors focus-ring rounded-[6px] py-1"
            >
              <span>Explore features</span>
              <i className="ri-arrow-right-line text-base" />
            </Link>
          </div>
        </div>

        <div className="mt-10 sm:mt-12">
          <ProductMockup />
        </div>
      </div>
    </section>
  );
};

export default Hero;
