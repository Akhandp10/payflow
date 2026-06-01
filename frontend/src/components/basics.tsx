/** Small building blocks that many pages use. */
import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Clock,
  Copy,
  Info,
  LoaderCircle,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from 'cn';
import type { ApiError } from '@/api/client';
import { formatPaise } from '@/lib/money';
import { formatDateTime } from '@/lib/time';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <svg viewBox="0 0 32 32" className="size-6" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-primary" />
        <path
          d="M11 24V8h7a5 5 0 0 1 0 10h-7"
          className="stroke-primary-foreground"
          fill="none"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      PayFlow
    </span>
  );
}

/** Shown wherever money appears, so nobody takes this for a real payment service. */
export function TestModeLabel({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm bg-caution-surface px-2 py-1 text-xs font-medium text-caution',
        className,
      )}
    >
      <Info className="size-3.5 shrink-0" aria-hidden="true" />
      Test mode, no real money
    </span>
  );
}

interface BusyButtonProps extends ComponentProps<typeof Button> {
  /** Shows that a request is running and blocks further clicks. */
  busy?: boolean;
}

export function BusyButton({ busy = false, disabled, children, ...rest }: BusyButtonProps) {
  return (
    <Button type="button" disabled={disabled || busy} aria-busy={busy} {...rest}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
      {children}
    </Button>
  );
}

interface FieldProps extends ComponentProps<typeof Input> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

export function Field({ label, hint, error, className, ...rest }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className="h-10 bg-card"
        {...rest}
      />
      {note && (
        <p id={`${id}-note`} className={cn('text-sm', error ? 'text-bad' : 'text-muted-foreground')}>
          {note}
        </p>
      )}
    </div>
  );
}

const STATUS: Record<string, { icon: LucideIcon; text: string; look: string }> = {
  SUCCEEDED: { icon: CircleCheck, text: 'Succeeded', look: 'bg-good-surface text-good' },
  PAID: { icon: CircleCheck, text: 'Paid', look: 'bg-good-surface text-good' },
  ACTIVE: { icon: CircleCheck, text: 'Active', look: 'bg-good-surface text-good' },
  PUBLISHED: { icon: CircleCheck, text: 'Sent', look: 'bg-good-surface text-good' },
  CREATED: { icon: CircleDashed, text: 'Awaiting payment', look: 'bg-info-surface text-info' },
  PROCESSING: { icon: Clock, text: 'Processing', look: 'bg-caution-surface text-caution' },
  PENDING: { icon: Clock, text: 'Pending', look: 'bg-caution-surface text-caution' },
  FAILED: { icon: CircleX, text: 'Failed', look: 'bg-bad-surface text-bad' },
  EXPIRED: { icon: CircleSlash, text: 'Expired', look: 'bg-muted text-muted-foreground' },
  REVOKED: { icon: CircleSlash, text: 'Revoked', look: 'bg-muted text-muted-foreground' },
};

export const statusText = (status: string) => STATUS[status]?.text ?? status;

/** Always an icon and a word, never only a colour. */
export function StatusBadge({ status }: { status: string }) {
  const { icon: Icon, text, look } = STATUS[status] ?? { icon: CircleDashed, text: status, look: 'bg-muted' };
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', look)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {text}
    </span>
  );
}

const NOTICES = {
  error: { icon: CircleAlert, look: 'bg-bad-surface text-bad', role: 'alert' },
  success: { icon: CircleCheck, look: 'bg-good-surface text-good', role: 'status' },
  info: { icon: Info, look: 'bg-info-surface text-info', role: undefined },
} as const;

export function Notice({ kind, className, children }: { kind: keyof typeof NOTICES; className?: string; children: ReactNode }) {
  const { icon: Icon, look, role } = NOTICES[kind];
  return (
    <div role={role} className={cn('flex items-start gap-2 rounded-md px-3 py-2.5 text-sm', look, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function LoadFailed({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <div className="grid justify-items-center gap-3 px-4 py-12 text-center">
      <CircleAlert className="size-6 text-bad" aria-hidden="true" />
      <p role="alert">{error.message}</p>
      <Button variant="outline" onClick={onRetry}>
        <RotateCcw aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </p>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-1 px-4 py-14 text-center">
      <Icon className="mb-2 size-6 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function CopyButton({ text, label, ...rest }: { text: string; label: string } & ComponentProps<typeof Button>) {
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
    <Button type="button" variant="outline" onClick={copy} {...rest}>
      {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{state === 'idle' ? label : state === 'copied' ? 'Copied' : 'Copy failed'}</span>
    </Button>
  );
}

export function Money({ paise, className }: { paise: number; className?: string }) {
  return <span className={cn('money', className)}>{formatPaise(paise)}</span>;
}

export function When({ time }: { time: string }) {
  return (
    <time dateTime={time} className="whitespace-nowrap">
      {formatDateTime(time)}
    </time>
  );
}

/** The start of an ID. Hovering shows all of it, and searching for this part finds it. */
export function ShortId({ id }: { id: string }) {
  return (
    <span title={id} className="font-mono text-xs">
      {id.slice(0, 8)}
    </span>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-block flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-title">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** A block of the page with a border. Not a floating card: there is no shadow. */
export function Panel({ title, action, className, children }: { title?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn('rounded-lg border bg-card', className)}>
      {title && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
          <h2 className="text-sm">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
