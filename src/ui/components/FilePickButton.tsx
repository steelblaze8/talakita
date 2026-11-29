import { useRef, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  accept?: string;
  className?: string | undefined;
  onFile: (file: File) => void;
  /** For tests; distinct when a screen has more than one picker. */
  testId?: string;
}

/** A normal-looking button that opens the file picker. */
export function FilePickButton({ children, accept = '.json,application/json', className, onFile, testId = 'file-input' }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        data-testid={testId}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow picking the same file again
          if (file) onFile(file);
        }}
      />
    </>
  );
}
