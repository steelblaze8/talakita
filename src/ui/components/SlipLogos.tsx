import { useMemo, useState } from 'react';
import { getDb, updateBusinessSlipLogo, useBusinesses } from '../../data/index.ts';
import type { Business } from '../../domain/index.ts';
import { logoFromJson, logoToJson } from '../../print/logo.ts';
import { errorMessage } from '../format.ts';
import { logoFromFile, logoPreviewUrl } from '../print/slipLogo.ts';
import { FilePickButton } from './FilePickButton.tsx';

function LogoRow({ business }: { business: Business }) {
  const stored = business.slipLogo;
  const preview = useMemo(() => {
    const logo = logoFromJson(stored);
    return logo ? logoPreviewUrl(logo) : null;
  }, [stored]);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File) {
    setError(null);
    try {
      await updateBusinessSlipLogo(getDb(), business.id, logoToJson(await logoFromFile(file)));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="slip-logo stack" role="group" aria-label={`${business.label} slip logo`}>
      <strong>{business.label}</strong>
      {preview ? (
        <img className="slip-logo-preview" src={preview} alt={`${business.label} logo as it prints`} />
      ) : (
        <p className="small muted">Prints the name: {business.fullName}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="waiting-actions">
        <FilePickButton accept="image/*" className="secondary" testId={`slip-logo-input-${business.id}`} onFile={(f) => void pick(f)}>
          {preview ? 'Change logo' : 'Add logo'}
        </FilePickButton>
        {preview && (
          <button type="button" className="secondary"
            onClick={() => void updateBusinessSlipLogo(getDb(), business.id, null).catch((e: unknown) => setError(errorMessage(e)))}>
            Remove logo
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Settings → Printer → Slip logo (specs/v4 F8-20): a business's logo prints
 * at the top of its slips in place of its name. Saved with the business, so
 * with cloud sync on every phone prints the same slip (D80).
 */
export function SlipLogos() {
  const businesses = useBusinesses() ?? [];
  return (
    <fieldset className="stack">
      <legend className="field-legend">Slip logo</legend>
      <p className="small muted">A dark logo on a light background prints best. It replaces the business name at the top of the slip.</p>
      {businesses.map((b) => <LogoRow key={b.id} business={b} />)}
    </fieldset>
  );
}
