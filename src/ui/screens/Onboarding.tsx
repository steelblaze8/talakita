/**
 * First-run setup (HANDOFF §6.1), target < 2 minutes. Settings are saved only
 * at the end; products are saved as they're added (and survive a reload).
 */
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { addProduct, getDb, getOrCreateDeviceId, restoreFromFile, saveSettings, useProducts } from '../../data/index.ts';
import { FilePickButton } from '../components/FilePickButton.tsx';
import {
  CATEGORY_LABEL,
  TAGLINE,
} from '../../copy.ts';
import {
  MAX_BUSINESS_NAME,
  MAX_STAFF_NAME,
  centavosToDisplay,
  listCategories,
  type TaxRegime,
} from '../../domain/index.ts';
import { ImportMenuButton } from '../components/MenuTransfer.tsx';
import { ProductForm } from '../components/ProductForm.tsx';
import { errorMessage } from '../format.ts';
import { promptInstall, requestPersistentStorage, useInstallState } from '../pwa/install.ts';

const STEPS = ['business', 'staff', 'tax', 'menu', 'products', 'install'] as const;
type Step = (typeof STEPS)[number];

interface Draft {
  businessName: string;
  staffName: string;
  taxRegime: TaxRegime;
  menuOwner: boolean;
}

function Brand() {
  return (
    <div className="brand">
      <h1 className="brand-name">
        Tala<span className="brand-kita">Kita</span>
      </h1>
      <p className="brand-sub">
        {CATEGORY_LABEL} · {TAGLINE}
      </p>
    </div>
  );
}

interface StepProps {
  step: Step;
  title: string;
  children: ReactNode;
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  /** Rendered below the step card (e.g. "Restore from a backup"). */
  footer?: ReactNode;
}

/** Not a <form>: steps may contain their own forms (e.g. the product form). */
function StepFrame({ step, title, children, onBack, onNext, nextLabel = 'Next', nextDisabled, footer }: StepProps) {
  const index = STEPS.indexOf(step);
  return (
    <main className="screen onboarding">
      <Brand />
      <section className="card stack" aria-labelledby="step-title">
        <p className="step-count">
          Step {index + 1} of {STEPS.length}
        </p>
        <h2 id="step-title">{title}</h2>
        {children}
        <div className="row">
          {onBack && (
            <button type="button" className="secondary grow" onClick={onBack}>
              Back
            </button>
          )}
          <button type="button" className="grow" disabled={nextDisabled} onClick={onNext}>
            {nextLabel}
          </button>
        </div>
      </section>
      {footer}
    </main>
  );
}

function TextStep(props: {
  step: Step;
  title: string;
  label: string;
  hint: string;
  value: string;
  max: number;
  placeholder: string;
  onChange: (v: string) => void;
  onBack?: () => void;
  onNext: () => void;
  footer?: ReactNode;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const empty = !props.value.trim();
  const next = () => (empty ? setTouched(true) : props.onNext());
  return (
    <StepFrame step={props.step} title={props.title} {...(props.onBack ? { onBack: props.onBack } : {})} onNext={next}
      footer={props.footer}>
      <form
        className="field"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          next();
        }}
      >
        <label htmlFor={id}>{props.label}</label>
        <input
          id={id}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          maxLength={props.max}
          placeholder={props.placeholder}
          autoComplete="off"
          autoFocus
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="muted small">
          {props.hint}
        </p>
      </form>
      {touched && empty && (
        <p className="error" role="alert">
          Please fill this in.
        </p>
      )}
    </StepFrame>
  );
}

function Choice<T extends string | boolean>(props: {
  name: string;
  value: T;
  current: T;
  label: string;
  detail?: string;
  onPick: (v: T) => void;
}) {
  const id = useId();
  return (
    <label className="choice" htmlFor={id}>
      <input
        id={id}
        type="radio"
        name={props.name}
        checked={props.current === props.value}
        onChange={() => props.onPick(props.value)}
      />
      <span>
        <strong>{props.label}</strong>
        {props.detail && <span className="muted small block">{props.detail}</span>}
      </span>
    </label>
  );
}

function InstallHelp() {
  const install = useInstallState();
  const [outcome, setOutcome] = useState<string | null>(null);

  if (install.standalone || install.justInstalled) {
    return <p className="notice">TalaKita is on your home screen. 👍</p>;
  }
  return (
    <div className="stack">
      <p>
        Add TalaKita to your home screen. It opens like an app, works without internet, and helps keep your sales
        records from being cleared by the browser.
      </p>
      {install.canPrompt ? (
        <button
          type="button"
          onClick={() =>
            void promptInstall().then((r) => setOutcome(r === 'accepted' ? 'Installed.' : 'You can install it later.'))
          }
        >
          Install TalaKita
        </button>
      ) : install.isIos ? (
        <ol className="steps-list">
          <li>
            Tap the <strong>Share</strong> button in Safari.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong>.
          </li>
        </ol>
      ) : (
        <p className="muted">
          Open your browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
        </p>
      )}
      {outcome && <p className="notice">{outcome}</p>}
    </div>
  );
}

/** New or reset phone: bring everything back from a backup file instead of setting up. */
function RestoreFromBackup() {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section className="card stack" aria-label="Restore from a backup">
      <p className="small">
        <strong>Moving to a new phone?</strong> Restore your products, sales and settings from a TalaKita backup file.
      </p>
      <FilePickButton className="secondary" onFile={(file) => {
        file.text()
          .then((text) => restoreFromFile(getDb(), text))
          .then((r) => {
            if (!r.ok) return setStatus({ ok: false, text: r.error });
            setStatus({ ok: true, text: `Restored: ${r.summary}.` });
            void requestPersistentStorage();
          })
          .catch((e) => setStatus({ ok: false, text: errorMessage(e) }));
      }}>
        Restore from a backup
      </FilePickButton>
      {status && <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>}
    </section>
  );
}

export function Onboarding() {
  const [step, setStep] = useState<Step>('business');
  const [draft, setDraft] = useState<Draft>({ businessName: '', staffName: '', taxRegime: 'unset', menuOwner: true });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const products = useProducts();

  const go = (s: Step) => () => setStep(s);
  const set = <K extends keyof Draft>(key: K) => (value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  // The device id is created as soon as the phone gets a name (§6.1 step 2).
  useEffect(() => {
    if (step === 'tax') void getOrCreateDeviceId(getDb());
  }, [step]);

  async function finish() {
    setSaving(true);
    try {
      await saveSettings(getDb(), { ...draft, taxBase: 'gross', onboardingDone: true });
      await requestPersistentStorage();
      // App switches to the main screens via the live settings query.
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  switch (step) {
    case 'business':
      return (
        <TextStep
          step={step}
          title="What is your business called?"
          label="Business name"
          hint="Shown at the top of every order slip."
          placeholder="e.g. Aling Nena's Carinderia"
          max={MAX_BUSINESS_NAME}
          value={draft.businessName}
          onChange={set('businessName')}
          onNext={go('staff')}
          footer={<RestoreFromBackup />}
        />
      );
    case 'staff':
      return (
        <TextStep
          step={step}
          title="Who uses this phone?"
          label="Staff / phone name"
          hint="Helps tell sales apart when two phones are used."
          placeholder="e.g. Ana's phone"
          max={MAX_STAFF_NAME}
          value={draft.staffName}
          onChange={set('staffName')}
          onBack={go('business')}
          onNext={go('tax')}
        />
      );
    case 'tax':
      return (
        <StepFrame step={step} title="Which tax do you pay?" onBack={go('staff')} onNext={go('menu')}>
          <fieldset className="stack">
            <legend className="muted small">Used only for the quarterly estimate. You can change it later.</legend>
            <Choice name="tax" value="percentage3" current={draft.taxRegime} onPick={set('taxRegime')}
              label="3% percentage tax" detail="Quarterly BIR Form 2551Q" />
            <Choice name="tax" value="eight" current={draft.taxRegime} onPick={set('taxRegime')}
              label="8% option" detail="8% of sales above ₱250,000 a year" />
            <Choice name="tax" value="unset" current={draft.taxRegime} onPick={set('taxRegime')}
              label="Not sure yet" detail="Ask your bookkeeper; set it in Settings later" />
          </fieldset>
        </StepFrame>
      );
    case 'menu':
      return (
        <StepFrame step={step} title="Is this the main phone that manages the menu?" onBack={go('tax')} onNext={go('products')}>
          <fieldset className="stack">
            <legend className="visually-hidden">Main phone</legend>
            <Choice name="owner" value={true} current={draft.menuOwner} onPick={set('menuOwner')}
              label="Yes, this is the main phone" detail="You'll add the products here." />
            <Choice name="owner" value={false} current={draft.menuOwner} onPick={set('menuOwner')}
              label="No, another phone has the menu" detail="Import the menu file from the main phone." />
          </fieldset>
          {!draft.menuOwner && <ImportMenuButton label="Import menu from main phone" className="secondary" />}
        </StepFrame>
      );
    case 'products': {
      const list = products ?? [];
      return (
        <StepFrame step={step} title="Add your products" onBack={go('menu')} onNext={go('install')}
          nextLabel={list.length > 0 ? 'Next' : 'Skip for now'}>
          <p className="muted small">You can skip this and use custom items, or add more later.</p>
          {list.length > 0 && (
            <ul className="list" aria-label="Products added">
              {list.map((p) => (
                <li key={p.id} className="list-row">
                  <span>
                    {p.name} <span className="muted small">· {p.category}</span>
                  </span>
                  <span className="amount">{centavosToDisplay(p.priceCentavos)}</span>
                </li>
              ))}
            </ul>
          )}
          <ProductForm
            categories={listCategories(list)}
            submitLabel="Add product"
            onSubmit={(input) => addProduct(getDb(), input)}
          />
        </StepFrame>
      );
    }
    case 'install':
      return (
        <StepFrame step={step} title="Put TalaKita on your home screen" onBack={go('products')} onNext={() => void finish()}
          nextLabel="Start selling" nextDisabled={saving}>
          <InstallHelp />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </StepFrame>
      );
  }
}
