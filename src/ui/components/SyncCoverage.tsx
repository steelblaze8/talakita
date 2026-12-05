/**
 * "Do these totals include every phone?" (HANDOFF_E9 §7), under a report while
 * signed in to a store: "All phones synced", or one line per phone that is
 * behind ("Phone B last synced yesterday 6:12 PM").
 */
import { useOtherPhoneSyncs } from '../../data/index.ts';
import { coverageText, syncCoverage } from '../../domain/index.ts';
import { useSubscribable, useSync } from '../sync/context.ts';

export function SyncCoverage({ deviceId, dateKey }: { deviceId: string; dateKey: string }) {
  const sync = useSync();
  const store = useSubscribable(sync.store);
  const phones = useOtherPhoneSyncs(deviceId);
  if (!sync.isEnabled() || !store || phones === undefined) return null;
  const now = new Date();
  const coverage = syncCoverage(phones, dateKey, now);
  return (
    <div className={coverage.complete ? 'muted small' : 'notice'} data-testid="sync-coverage" role="note">
      {coverageText(coverage, now).map((line) => (
        <p key={line}>{line}</p>
      ))}
      {!coverage.complete && <p className="small">These totals may be missing their latest sales.</p>}
    </div>
  );
}
