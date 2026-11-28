import { useSettings } from '../data/index.ts';
import { Onboarding } from './screens/Onboarding.tsx';
import { Shell } from './Shell.tsx';
import { UpdatePrompt } from './UpdatePrompt.tsx';

export function App() {
  const settings = useSettings(); // undefined = loading, null = not set up yet

  return (
    <>
      {settings === undefined ? (
        <div className="splash" aria-busy="true" />
      ) : settings === null || !settings.onboardingDone ? (
        <Onboarding />
      ) : (
        <Shell settings={settings} />
      )}
      <UpdatePrompt />
    </>
  );
}
