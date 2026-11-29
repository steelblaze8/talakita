import { Suspense, use } from 'react';
import { openDb, useSettings } from '../data/index.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { Shell } from './Shell.tsx';
import { UpdatePrompt } from './UpdatePrompt.tsx';
import { SyncContext } from './sync/context.ts';
import { loadSyncAdapter } from './sync/load.ts';

const splash = <div className="splash" aria-busy="true" />;

function Main() {
  // Suspends until the database is open; a failed open throws to the ErrorBoundary.
  use(openDb());
  const sync = use(loadSyncAdapter());
  const settings = useSettings(); // undefined = loading, null = not set up yet

  if (settings === undefined) return splash;
  return (
    <SyncContext value={sync}>
      {settings === null || !settings.onboardingDone ? <Onboarding /> : <Shell settings={settings} />}
    </SyncContext>
  );
}

export function App() {
  return (
    <>
      <ErrorBoundary>
        <Suspense fallback={splash}>
          <Main />
        </Suspense>
      </ErrorBoundary>
      {/* Outside the boundary: installing a fixed version is one way out of a crash. */}
      <UpdatePrompt />
    </>
  );
}
