import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { Skeleton } from '@/components/ui';
import { applyPrefs, usePrefs } from '@/lib/prefs';
import { Layout } from './Layout';
import HomePage from './HomePage';
import NotFound from './NotFound';

const SimulatorPage = lazy(() => import('@/features/simulator/SimulatorPage'));
const JourneysPage = lazy(() => import('@/features/journeys/JourneysPage'));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const SetupPage = lazy(() => import('@/features/setup/SetupPage'));
const HardwarePage = lazy(() => import('@/features/hardware/HardwarePage'));
const EconomicsPage = lazy(() => import('@/features/economics/EconomicsPage'));
const PrivacyPage = lazy(() => import('./PrivacyPage'));

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 } },
});

function PageFallback() {
  return (
    <div className="container-page py-10">
      <Skeleton className="mb-4 h-10 w-72" label="Loading page" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export function App() {
  const { theme, fontScale } = usePrefs();
  useEffect(() => {
    applyPrefs(theme, fontScale);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyPrefs('system', fontScale);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme, fontScale]);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="simulator" element={<Suspense fallback={<PageFallback />}><SimulatorPage /></Suspense>} />
              <Route path="journeys/*" element={<Suspense fallback={<PageFallback />}><JourneysPage /></Suspense>} />
              <Route path="app/*" element={<Suspense fallback={<PageFallback />}><DashboardPage /></Suspense>} />
              <Route path="setup" element={<Suspense fallback={<PageFallback />}><SetupPage /></Suspense>} />
              <Route path="hardware" element={<Suspense fallback={<PageFallback />}><HardwarePage /></Suspense>} />
              <Route path="economics" element={<Suspense fallback={<PageFallback />}><EconomicsPage /></Suspense>} />
              <Route path="privacy" element={<Suspense fallback={<PageFallback />}><PrivacyPage /></Suspense>} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
}
