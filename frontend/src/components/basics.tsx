/** Small building blocks that many pages use. */
import {
  Check,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  CornerDownLeft,
  Info,
  LoaderCircle,
  Minus,
  RotateCcw,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from 'cn';
import type { ApiError } from '@/api/client';
import { formatPaise } from '@/lib/money';
import { formatDateTime, formatRecent } from '@/lib/time';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

/** The name takes the colour of its surroundings. On dark green the mark is always mint. */
export function Logo({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-lg font-bold tracking-tight', className)}>
      <svg viewBox="0 0 28 28" className="size-7" aria-hidden="true">
        <rect width="28" height="28" rx="7" className={onDark ? 'fill-mark' : 'fill-primary'} />
        <path
          d="M10 21V7.5h5.6a4.25 4.25 0 0 1 0 8.5H10"
          className={onDark ? 'stroke-on-mark' : 'stroke-primary-foreground'}
          fill="none"
          strokeWidth="2.8"
        />
      </svg>
      PayFlow
    </span>
  );
}

/** Shown wherever money appears, so nobody takes this for a real payment service. */
export function TestModeLabel({ long = false, className }: { long?: boolean; className?: string }) {
  return (
    <span
      title="PayFlow is a simulation. No real money is moved."
      className={cn(
        'inline-flex h-7 items-center rounded-sm bg-warning-bg px-2.5 text-sm font-semibold whitespace-nowrap text-warning',
        className,
      )}
    >
      {long ? 'Test mode, no real money' : 'Test mode'}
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
  /** A small button inside the field, on the right. */
  action?: ReactNode;
}

export function Field({ label, hint, error, action, className, ...rest }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
      <Input
        id={id}
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={cn(action && 'pr-18')}
        {...rest}
      />
      {action && <div className="absolute inset-y-0 right-1.5 flex items-center">{action}</div>}
      </div>
      {note && (
        <p id={`${id}-note`} className={cn('text-sm', error ? 'text-error' : 'text-muted-foreground')}>
          {note}
        </p>
      )}
    </div>
  );
}

const GOOD = 'bg-success-bg text-success';
const BAD = 'bg-error-bg text-error';
const WAITING = 'bg-warning-bg text-warning';
const RETURNED = 'bg-refund-bg text-refund';
const QUIET = 'bg-neutral text-muted-foreground';

const STATUS: Record<string, { icon: LucideIcon; text: string; look: string }> = {
  SUCCEEDED: { icon: Check, text: 'Succeeded', look: GOOD },
  PAID: { icon: Check, text: 'Paid', look: GOOD },
  ACTIVE: { icon: Check, text: 'Active', look: GOOD },
  PUBLISHED: { icon: Check, text: 'Sent', look: GOOD },
  REFUNDED: { icon: CornerDownLeft, text: 'Refunded', look: RETURNED },
  PARTIALLY_REFUNDED: { icon: CornerDownLeft, text: 'Partially refunded', look: RETURNED },
  CREATED: { icon: Circle, text: 'Created', look: QUIET },
  REVOKED: { icon: Minus, text: 'Revoked', look: QUIET },
  PROCESSING: { icon: Clock, text: 'Processing', look: WAITING },
  PENDING: { icon: Clock, text: 'Pending', look: WAITING },
  DECLINED: { icon: X, text: 'Declined', look: BAD },
  FAILED: { icon: X, text: 'Failed', look: BAD },
  EXPIRED: { icon: Minus, text: 'Expired', look: BAD },
};

/** Always an icon and a word, never only a colour. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { icon: Icon, text, look } = STATUS[status] ?? { icon: Circle, text: status, look: QUIET };
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-sm px-2 text-[0.8125rem] font-medium whitespace-nowrap',
        look,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
      {text}
    </span>
  );
}

/**
 * What a merchant sees for an order or payment. Refunds are separate records, so the stored
 * status stays PAID or SUCCEEDED, and only successful refunds change what is shown here.
 */
export function shownStatus({ status, amount, refunded }: { status: string; amount: number; refunded: number }): string {
  if (refunded >= amount) return 'REFUNDED';
  if (refunded > 0) return 'PARTIALLY_REFUNDED';
  return status === 'FAILED' ? 'DECLINED' : status;
}

const NOTICES = {
  error: { icon: CircleAlert, look: 'bg-error-bg text-error', role: 'alert' },
  success: { icon: CircleCheck, look: 'bg-success-bg text-success', role: 'status' },
  info: { icon: Info, look: 'bg-refund-bg text-refund', role: undefined },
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
      <CircleAlert className="size-6 text-error" aria-hidden="true" />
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

interface CopyButtonProps extends ComponentProps<typeof Button> {
  text: string;
  label: string;
  icon?: boolean;
}

export function CopyButton({ text, label, icon = true, ...rest }: CopyButtonProps) {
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
      {icon && (state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />)}
      <span aria-live="polite">{state === 'idle' ? label : state === 'copied' ? 'Copied' : 'Copy failed'}</span>
    </Button>
  );
}

export function Money({ paise, className }: { paise: number; className?: string }) {
  return <span className={cn('money', className)}>{formatPaise(paise)}</span>;
}

export function When({ time }: { time: string }) {
  return (
    <time dateTime={time} title={formatDateTime(time)} className="whitespace-nowrap">
      {formatRecent(time)}
    </time>
  );
}

/** The start of an ID. Hovering shows all of it, and searching for this part finds it. */
export function ShortId({ id, prefix = '' }: { id: string; prefix?: string }) {
  return (
    <span title={id}>
      {prefix}
      {id.slice(0, 8)}
    </span>
  );
}

export const LINK = 'rounded-sm font-medium text-primary underline underline-offset-3 hover:no-underline';

export function Receipt({ receipt }: { receipt: string | null | undefined }) {
  return receipt ? <span className="break-words">{receipt}</span> : <span className="text-muted-foreground">No receipt</span>;
}

/** The title row of a page. On phones the test mode label is in the bar above. */
export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-block flex min-h-11 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-title">{title}</h1>
        {description && <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <TestModeLabel className="max-lg:hidden" />
        {children}
      </div>
    </div>
  );
}

/** A block of the page with a border. */
export function Panel({ title, action, className, children }: { title?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn('overflow-hidden rounded-lg border bg-card', className)}>
      {title && (
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <h2 className="text-lg">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
