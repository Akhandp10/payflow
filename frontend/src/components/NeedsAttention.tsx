import { Check, CircleAlert, Clock, RotateCw, Undo2, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from 'cn';
import type { Attention } from '@/api/types';
import { useRead } from '@/lib/query';
import { LINK, LoadFailed, Panel } from './basics';
import { Skeleton } from './ui/skeleton';

interface Issue {
  icon: LucideIcon;
  look: string;
  title: string;
  text: string;
  link: { to: string; name: string };
}

const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString('en-IN')} ${more}`);

function wait(attention: Attention, now: number): string {
  if (!attention.nextAttemptAt) return '';
  const seconds = Math.round((new Date(attention.nextAttemptAt).getTime() - now) / 1000);
  if (seconds <= 0) return ' The next attempt is starting now.';
  return ` Next attempt in ${seconds < 90 ? many(seconds, 'second', 'seconds') : `${Math.round(seconds / 60)} minutes`}.`;
}

/** @param now when the numbers were loaded, so the waiting time fits them */
function issues(a: Attention, now: number): Issue[] {
  const all: (Issue | false)[] = [
    a.processingPayments > 0 && {
      icon: Clock,
      look: 'text-warning',
      title: many(a.processingPayments, 'payment is processing', 'payments are processing'),
      text: 'The bank has not answered. PayFlow will check again automatically.',
      link: { to: '/payments?status=PROCESSING', name: 'View payments' },
    },
    a.pendingRefunds > 0 && {
      icon: Undo2,
      look: 'text-warning',
      title: many(a.pendingRefunds, 'refund is pending', 'refunds are pending'),
      text: 'The bank has not answered. Do not repeat it, PayFlow will check again.',
      link: { to: '/refunds?status=PENDING', name: 'View refunds' },
    },
    a.retryingWebhooks > 0 && {
      icon: RotateCw,
      look: 'text-error',
      title: many(a.retryingWebhooks, 'webhook is retrying', 'webhooks are retrying'),
      text: `Hookline did not accept it.${wait(a, now)}`,
      link: { to: '/developers', name: 'View events' },
    },
    a.failedWebhooks > 0 && {
      icon: CircleAlert,
      look: 'text-error',
      title: many(a.failedWebhooks, 'webhook was given up', 'webhooks were given up'),
      text: 'PayFlow stopped after 20 attempts.',
      link: { to: '/developers', name: 'View events' },
    },
  ];
  return all.filter((issue) => issue !== false);
}

export function NeedsAttention() {
  const { data, error, dataUpdatedAt, refetch } = useRead<Attention>('/dashboard/attention', {
    // Something is changing by itself, so keep the panel up to date
    pollEvery: (a) => (a && (a.processingPayments || a.pendingRefunds || a.retryingWebhooks) ? 10_000 : false),
  });
  const open = data ? issues(data, dataUpdatedAt) : [];
  return (
    <Panel className="flex flex-col p-5.5">
      <h2 className="text-lg">Needs attention</h2>
      {!data ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <div role="status" aria-label="Loading" className="mt-5 grid gap-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-10 w-full" />
          </div>
        )
      ) : (
        <>
          {open.length === 0 ? (
            <p className="mt-3 mb-5 text-muted-foreground">Nothing right now. Unfinished payments and webhook problems appear here.</p>
          ) : (
            <ul className="mt-1 mb-4 divide-y divide-row-border">
              {open.map(({ icon: Icon, look, title, text, link }) => (
                <li key={title} className="flex gap-3.5 py-4">
                  <Icon className={cn('mt-0.5 size-5 shrink-0', look)} aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{title}</p>
                    <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">
                      {text}{' '}
                      <Link to={link.to} className={LINK}>
                        {link.name}
                      </Link>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div
            className={cn(
              'mt-auto flex gap-3 rounded-md p-3.5 text-[0.9375rem]',
              data.ledgerBalanced ? 'bg-success-bg text-success' : 'bg-error-bg text-error',
            )}
          >
            {data.ledgerBalanced ? (
              <Check className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
            ) : (
              <CircleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
            )}
            <div>
              <p className="font-semibold">{data.ledgerBalanced ? 'Ledger is balanced' : 'Ledger does not balance'}</p>
              <p>{data.ledgerBalanced ? 'Every debit has a matching credit.' : 'Debits and credits differ. Please report this.'}</p>
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}
