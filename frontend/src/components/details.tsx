/** Small pieces that several dashboard pages show. */
import type { ReactNode } from 'react';

const DATE = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function When({ time }: { time: string }) {
  return (
    <time dateTime={time} className="whitespace-nowrap">
      {DATE.format(new Date(time))}
    </time>
  );
}

/** The start of an ID. Hovering shows all of it. */
export function ShortId({ id }: { id: string }) {
  return (
    <span title={id} className="font-mono text-xs">
      {id.slice(0, 8)}
    </span>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}
