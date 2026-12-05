import { Suspense, use, useEffect, useState } from 'react';
import { firstLaunch, getDb, openDb, useSettings } from '../data/index.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { errorMessage } from './format.ts';
import { Shell } from './Shell.tsx';
import { UpdatePrompt } from './UpdatePrompt.tsx';
import { SyncContext } from './sync/context.ts';
import { loadSyncAdapter } from './sync/load.ts';

const splash = <div className="splash" aria-busy="true" />;

/**
 * First launch with no setup screens (specs/v4 F7-01): saves the defaults and
 * both menus, then the live settings query opens the order screen on Grumpy's.
 */
function FirstLaunch() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    firstLaunch(getDb()).catch((e: unknown) => setError(errorMessage(e)));
  }, []);
  return error ? <p className="error" role="alert">{error}</p> : splash;
}

function Main() {
  // Suspends until the database is open; a failed open throws to the ErrorBoundary.
  use(openDb());
  const sync = use(loadSyncAdapter());
  const settings = useSettings(); // undefined = loading, null = not set up yet

  if (settings === undefined) return splash;
  return (
    <SyncContext value={sync}>
      {settings === null || !settings.onboardingDone ? <FirstLaunch /> : <Shell settings={settings} />}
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
