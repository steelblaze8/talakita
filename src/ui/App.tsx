import { APP_NAME, CATEGORY_LABEL, TAGLINE } from '../copy.ts';
import { UpdatePrompt } from './UpdatePrompt.tsx';

// Milestone 1 placeholder screen. Replaced by onboarding + order screen in M4/M5.
const manilaDate = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

export function App() {
  return (
    <main className="hello">
      <h1>
        Tala<span className="brand-kita">Kita</span>
      </h1>
      <p className="category">{CATEGORY_LABEL}</p>
      <p>{TAGLINE}</p>
      <p data-testid="today">Today: {manilaDate.format(new Date())}</p>
      <p className="version">
        {APP_NAME} v{__APP_VERSION__}
      </p>
      <UpdatePrompt />
    </main>
  );
}
