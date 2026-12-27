import { useState } from 'react';

const FAQ_ITEMS = [
  {
    q: 'What is Volaitile Friday?',
    a: 'Volaitile Friday is a collaborative developer workspace that puts a multi-tab Monaco editor, Socket.IO room chat, and Friday AI 2.0 in one place.',
  },
  {
    q: 'How does real-time code editing handle concurrent users?',
    a: 'Each project file connects to a dedicated Yjs room through Hocuspocus so edits merge cleanly without overwriting teammates, and documents persist to MongoDB.',
  },
  {
    q: 'How does Friday AI read my project safely?',
    a: 'Friday indexes active project files and symbols to supply relevant lines as context, skips .env files and keys, redacts secret patterns, and falls back to an offline engine if Gemini is unavailable.',
  },
  {
    q: 'Can I self-host Volaitile Friday with Docker?',
    a: 'Yes. The repository includes a docker-compose.yml setup with MongoDB, Redis, the Node.js Express backend, and an Nginx frontend container.',
  },
  {
    q: 'What limits and security checks are enforced?',
    a: 'Workspaces support up to 25 members and 100 files at 200 KB per file. Passwords are hashed with bcrypt, JWT logout tokens are denylisted in Redis, and endpoints apply rate limiting.',
  },
];

export const FAQ = () => {
  const [openIdx, setOpenIdx] = useState(0);

  const toggle = (idx) => {
    setOpenIdx((curr) => (curr === idx ? null : idx));
  };

  return (
    <section id="faq" className="scroll-mt-20 border-t border-border bg-surface py-16 sm:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10">
          <h2 className="font-title font-bold text-3xl sm:text-4xl tracking-tight text-text leading-tight">
            Frequently asked questions
          </h2>
          <p className="mt-3 text-base text-muted leading-relaxed">
            Direct answers about collaboration, security checks, and self-hosting.
          </p>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIdx === idx;
            const contentId = `faq-content-${idx}`;
            const headerId = `faq-header-${idx}`;

            return (
              <div
                key={item.q}
                className="rounded-[10px] border border-border bg-bg overflow-hidden"
              >
                <button
                  id={headerId}
                  type="button"
                  onClick={() => toggle(idx)}
                  aria-expanded={isOpen}
                  aria-controls={contentId}
                  className="w-full flex items-center justify-between p-5 text-left text-base font-medium text-text hover:text-primary transition-colors focus-ring cursor-pointer"
                >
                  <span>{item.q}</span>
                  <i
                    className={`ri-arrow-down-s-line ml-4 text-lg text-muted transition-transform duration-150 ${
                      isOpen ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div
                    id={contentId}
                    role="region"
                    aria-labelledby={headerId}
                    className="px-5 pb-5 text-base text-muted leading-relaxed border-t border-border pt-4"
                  >
                    <p>{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default FAQ;
