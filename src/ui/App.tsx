import { Suspense, use } from 'react';
import { openDb, useSettings } from '../data/index.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { Shell } from './Shell.tsx';
import { UpdatePrompt } from './UpdatePrompt.tsx';

const splash = <div className="splash" aria-busy="true" />;

function Main() {
  // Suspends until the database is open; a failed open throws to the ErrorBoundary.
  use(openDb());
  const settings = useSettings(); // undefined = loading, null = not set up yet

  if (settings === undefined) return splash;
  if (settings === null || !settings.onboardingDone) return <Onboarding />;
  return <Shell settings={settings} />;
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
