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
    <div className="flex items-center gap-0.5 sm:gap-1">
      <button
        type="button"
        onClick={() => setFontScale(FONT_SCALES[(idx + 1) % FONT_SCALES.length])}
        className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-md px-2 font-bold hover:bg-surface-2"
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
        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md hover:bg-surface-2"
        aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      >
        <Icon name={dark ? 'sun' : 'moon'} />
      </button>
    </div>
  );
}

const REPO_URL = 'https://github.com/msamin-25/Home_Safe_Sensor';
const REPO_API_DOCS = `${REPO_URL}/blob/main/docs/api/README.md`;

export function Layout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 border-b border-border bg-bg/95 backdrop-blur">
        <div className="container-page flex min-h-16 items-center gap-2 sm:gap-3">
          <Link to="/" className="rounded-md no-underline text-text" aria-label="StillHot home">
            <Logo />
          </Link>
          <nav aria-label="Main" className="ml-auto hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    className={({ isActive }) =>
                      cn('inline-flex min-h-12 items-center gap-2 rounded-md px-3 font-bold no-underline', isActive ? 'bg-primary-soft text-primary' : 'text-text hover:bg-surface-2')
                    }
                  >
                    <Icon name={n.icon} size={19} />
                    {n.label}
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
        {open ? (
          <nav id="mobile-nav" aria-label="Main" className="border-t border-border bg-bg lg:hidden">
            <ul className="container-page grid grid-cols-1 gap-1 py-2">
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    className={({ isActive }) => cn('flex min-h-12 items-center gap-3 rounded-md px-3 font-bold no-underline', isActive ? 'bg-primary-soft text-primary' : 'text-text')}
                  >
                    <Icon name={n.icon} />
                    {n.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <Outlet />
      </main>
      <footer className="mt-10 border-t border-border bg-surface-2">
        <div className="container-page grid grid-cols-1 gap-3 py-8 text-[0.95rem] text-muted md:grid-cols-[1fr_auto]">
          <p>
            <strong className="text-text">StillHot is a reminder, not a certified safety device.</strong> It does not turn off your stove, has no camera or
            microphone, and can&rsquo;t promise that every problem will be noticed. All people, homes and numbers in this demo are fictional.
          </p>
          <p className="flex flex-wrap gap-4">
            <Link to="/privacy">Privacy, in plain language</Link>
            <a href={DEMO_MODE ? REPO_API_DOCS : `${API_URL}/docs`}>API reference</a>
            {DEMO_MODE ? <a href={REPO_URL}>Source code</a> : null}
          </p>
        </div>
      </footer>
    </div>
  );
}
