import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Icon, cn, type IconName } from '@/components/ui';
import { API_URL, DEMO_MODE } from '@/lib/api';
import { FONT_SCALES, usePrefs } from '@/lib/prefs';

const NAV: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/simulator', label: 'Simulator', icon: 'sparkle' },
  { to: '/journeys', label: 'Journeys', icon: 'map' },
  { to: '/app', label: 'Family app', icon: 'users' },
  { to: '/setup', label: 'Set up', icon: 'qr' },
  { to: '/hardware', label: 'Hardware', icon: 'cube' },
  { to: '/economics', label: 'Economics', icon: 'chart' },
];

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-bold', className)}>
      <svg width="34" height="34" viewBox="0 0 64 64" aria-hidden>
        <rect x="4" y="4" width="56" height="56" rx="16" fill="var(--primary)" />
        <path d="M22 40c0-6 6-8 6-14m8 14c0-6 6-8 6-14" stroke="var(--on-primary)" strokeWidth="5" strokeLinecap="round" fill="none" />
        <circle cx="32" cy="48" r="3.5" fill="#F5B95B" />
      </svg>
      <span className="text-[1.15rem] tracking-tight sm:text-[1.25rem]">StillHot</span>
    </span>
  );
}

function Prefs() {
  const { theme, setTheme, fontScale, setFontScale } = usePrefs();
  const dark = theme === 'dark' || (theme === 'system' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const idx = FONT_SCALES.indexOf(fontScale as (typeof FONT_SCALES)[number]);
  return (
    <div className="flex items-center gap-0.5 sm:gap-1 lg:rounded-full lg:border lg:border-border lg:bg-surface/70 lg:px-1">
      <button
        type="button"
        onClick={() => setFontScale(FONT_SCALES[(idx + 1) % FONT_SCALES.length])}
        className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-full px-2 font-bold transition-colors hover:bg-surface-2"
        aria-label={`Text size: ${Math.round(fontScale * 100)}%. Press to change.`}
      >
        <Icon name="textSize" />
        <span className="hidden text-[0.8rem] tabular sm:inline" aria-hidden>
          {Math.round(fontScale * 100)}%
        </span>
      </button>
      <button
        type="button"
        onClick={() => setTheme(dark ? 'light' : 'dark')}
        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full transition-colors hover:bg-surface-2"
        aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={dark ? 'sun' : 'moon'} initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={{ duration: 0.18 }} className="inline-flex">
            <Icon name={dark ? 'sun' : 'moon'} />
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

const REPO_URL = 'https://github.com/msamin-25/Home_Safe_Sensor';
const REPO_API_DOCS = `${REPO_URL}/blob/main/docs/api/README.md`;

const EXPLORE_LINKS = NAV;

/** First path segment: route changes inside a page (journeys personas, household tabs) don't re-animate or scroll. */
const section = (path: string) => path.split('/')[1] ?? '';

export function Layout() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  const sec = section(loc.pathname);
  // New page → top. Switching persona inside /journeys keeps the reader where they are.
  const scrollKey = sec === 'journeys' ? sec : loc.pathname;
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [scrollKey]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header
        className={cn(
          'sticky top-0 z-40 border-b bg-bg/85 backdrop-blur-md backdrop-saturate-150 transition-[box-shadow,border-color] duration-[var(--motion)]',
          scrolled ? 'border-border shadow-1' : 'border-transparent',
        )}
      >
        <div className="container-page flex min-h-16 items-center gap-2 sm:gap-3">
          <Link to="/" className="group rounded-md no-underline text-text" aria-label="StillHot home">
            <Logo className="transition-transform duration-[var(--motion)] group-hover:scale-[1.03]" />
          </Link>
          <nav aria-label="Main" className="ml-auto hidden lg:block">
            <ul className="flex items-center gap-0.5">
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    className={({ isActive }) =>
                      cn(
                        'relative inline-flex min-h-12 items-center gap-2 rounded-md px-3 font-bold no-underline transition-colors duration-[var(--motion-fast)]',
                        isActive ? 'text-primary' : 'text-text hover:bg-surface-2',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-md bg-primary-soft" transition={{ type: 'spring', stiffness: 480, damping: 38 }} aria-hidden />
                        ) : null}
                        <Icon name={n.icon} size={19} className="relative" />
                        <span className="relative">{n.label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center lg:ml-2">
            <Prefs />
            <button
              type="button"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md hover:bg-surface-2 lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen((v) => !v)}
            >
              <Icon name={open ? 'x' : 'menu'} label={open ? 'Close menu' : 'Open menu'} />
            </button>
          </div>
        </div>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.nav
              id="mobile-nav"
              aria-label="Main"
              className="overflow-hidden border-t border-border bg-bg lg:hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }}
            >
              <ul className="container-page grid grid-cols-1 gap-1 py-2 sm:grid-cols-2">
                {NAV.map((n) => (
                  <li key={n.to}>
                    <NavLink
                      to={n.to}
                      className={({ isActive }) =>
                        cn('flex min-h-12 items-center gap-3 rounded-md px-3 font-bold no-underline', isActive ? 'bg-primary-soft text-primary' : 'text-text hover:bg-surface-2')
                      }
                    >
                      <Icon name={n.icon} />
                      {n.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <div key={sec} className="page-enter">
          <Outlet />
        </div>
      </main>
      <footer className="mt-16 border-t border-border bg-surface-2">
        <div className="container-page grid grid-cols-1 gap-8 py-10 text-[0.95rem] text-muted md:grid-cols-[1.6fr_1fr_1fr]">
          <div>
            <Logo className="text-text" />
            <p className="mt-3 max-w-md">
              <strong className="text-text">StillHot is a reminder, not a certified safety device.</strong> It does not turn off your stove, has no camera or
              microphone, and can&rsquo;t promise that every problem will be noticed. All people, homes and numbers in this demo are fictional.
            </p>
          </div>
          <nav aria-label="Explore">
            <p className="mb-2 font-bold text-text">Explore</p>
            <ul className="grid grid-cols-2 gap-x-4">
              {EXPLORE_LINKS.map((n) => (
                <li key={n.to}>
                  <Link to={n.to} className="inline-flex min-h-11 items-center text-muted no-underline hover:text-primary hover:underline">
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="About">
            <p className="mb-2 font-bold text-text">About</p>
            <ul className="grid grid-cols-1 gap-y-1">
              <li>
                <Link to="/privacy" className="inline-flex min-h-11 items-center">
                  Privacy, in plain language
                </Link>
              </li>
              <li>
                <a href={DEMO_MODE ? REPO_API_DOCS : `${API_URL}/docs`} className="inline-flex min-h-11 items-center">
                  API reference
                </a>
              </li>
              {DEMO_MODE ? (
                <li>
                  <a href={REPO_URL} className="inline-flex min-h-11 items-center">
                    Source code
                  </a>
                </li>
              ) : null}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
