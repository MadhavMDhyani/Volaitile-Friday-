import { Link } from 'react-router-dom';

export const HowItWorks = () => {
  const steps = [
    {
      num: '01',
      title: 'Create a project workspace',
      desc: 'Start a project from your dashboard with starter README.md, index.js, and package.json files ready immediately.',
    },
    {
      num: '02',
      title: 'Invite collaborators by email',
      desc: 'Search teammates, add up to 25 project members, and verify JWT permissions before anyone opens a room or file.',
    },
    {
      num: '03',
      title: 'Edit, chat, and apply AI diffs',
      desc: 'Write code together in Monaco, ask @friday inside room chat, and apply reviewed multi-file diffs with rollback safety.',
    },
  ];

  return (
    <section id="how-it-works" className="scroll-mt-20 border-t border-border bg-bg py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="max-w-xl">
            <h2 className="font-title font-bold text-3xl sm:text-4xl tracking-tight text-text leading-tight">
              How it works
            </h2>
            <p className="mt-3 text-base text-muted leading-relaxed">
              Sign in, create a repository workspace, and invite your team in three concrete steps.
            </p>
          </div>
          <Link
            to="/register"
            className="h-10 px-5 inline-flex items-center justify-center rounded-[6px] text-sm font-medium bg-primary text-primary-fg hover:bg-primary-hover transition-colors focus-ring self-start md:self-auto"
          >
            Start a workspace
          </Link>
        </div>

        <ol className="divide-y divide-border border-y border-border bg-surface rounded-[10px]">
          {steps.map((step) => (
            <li
              key={step.num}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8 p-6 sm:p-8 items-start"
            >
              <div className="md:col-span-2 font-mono text-sm font-semibold text-primary">
                Step {step.num}
              </div>
              <div className="md:col-span-4 font-title text-xl font-semibold text-text">
                {step.title}
              </div>
              <div className="md:col-span-6 text-base text-muted leading-relaxed">
                {step.desc}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

export default HowItWorks;
