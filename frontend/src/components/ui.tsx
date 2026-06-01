import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

const BUTTON_STYLES = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800',
  secondary: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  link: 'text-brand-700 underline-offset-4 hover:underline',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: keyof typeof BUTTON_STYLES;
  /** Shows that a request is running and blocks further clicks. */
  busy?: boolean;
}

export function Button({ look = 'primary', busy = false, disabled, className = '', children, ...rest }: ButtonProps) {
  const size = look === 'link' ? 'py-1' : 'min-h-11 px-4 py-2';
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy}
      className={`rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${size} ${BUTTON_STYLES[look]} ${className}`}
      {...rest}
    >
      {busy ? 'Please wait…' : children}
    </button>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Field({ label, hint, error, id, ...rest }: FieldProps) {
  const fieldId = id ?? rest.name;
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={fieldId} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={fieldId}
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${fieldId}-note` : undefined}
        className="min-h-11 w-full rounded-md border border-stone-300 bg-white px-3 aria-invalid:border-red-700"
        {...rest}
      />
      {note && (
        <p id={`${fieldId}-note`} className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-stone-600'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  PAID: 'bg-green-100 text-green-900',
  SUCCEEDED: 'bg-green-100 text-green-900',
  ACTIVE: 'bg-green-100 text-green-900',
  CREATED: 'bg-sky-100 text-sky-900',
  PROCESSING: 'bg-amber-100 text-amber-900',
  PENDING: 'bg-amber-100 text-amber-900',
  FAILED: 'bg-red-100 text-red-900',
};

export function StatusBadge({ status }: { status: string }) {
  const text = status.charAt(0) + status.slice(1).toLowerCase();
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? 'bg-stone-200 text-stone-800'}`}>
      {text}
    </span>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
      {children}
    </p>
  );
}

export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3 py-10 text-center">
      <p role="alert">{message}</p>
      <Button look="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p role="status" className="py-10 text-center text-stone-600">
      {label}
    </p>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed'); // the browser refused; the text can still be selected by hand
    }
    setTimeout(() => setState('idle'), 2000);
  }
  return (
    <Button look="secondary" onClick={copy}>
      {state === 'idle' ? label : state === 'copied' ? 'Copied' : 'Copy failed'}
    </Button>
  );
}

export function Logo() {
  return <span className="text-lg font-semibold tracking-tight text-brand-700">PayFlow</span>;
}
