import { BRAND } from '../../config/brand.ts';

/**
 * "TalaKita™" as text (no logo file yet): the last capitalised word in the
 * second colour. ™ only here (About and first run), never ® (HANDOFF_v3 §3.2).
 */
export function Wordmark() {
  const [, head = BRAND.appName, tail = ''] = /^(.+?)([A-Z][a-z]+)$/.exec(BRAND.appName) ?? [];
  return (
    <>
      {head}
      {tail && <span className="brand-kita">{tail}</span>}
      <span className="brand-tm">™</span>
    </>
  );
}
