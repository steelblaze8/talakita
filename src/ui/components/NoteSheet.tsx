import { useId, useState } from 'react';
import { MAX_NOTE } from '../../domain/index.ts';
import { Sheet } from './Sheet.tsx';

/** Add, change or (left empty) remove a line's note (specs/v4 F11-01). */
export function NoteSheet({ name, initial, onSave, onClose }: {
  name: string;
  initial: string;
  onSave: (note: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [note, setNote] = useState(initial);
  return (
    <Sheet title={`Note for ${name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave(note); onClose(); }}>
        <div className="field">
          <label htmlFor={id}>Note</label>
          <input id={id} value={note} maxLength={MAX_NOTE} placeholder="No egg, less ice" autoComplete="off" enterKeyHint="done"
            onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="row">
          <button type="button" className="secondary grow" onClick={onClose}>Cancel</button>
          <button type="submit" className="grow">Save note</button>
        </div>
      </form>
    </Sheet>
  );
}
