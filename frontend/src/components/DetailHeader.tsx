import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Money, StatusBadge, TestModeLabel } from './basics';

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-3 inline-flex min-h-8 items-center gap-1.5 rounded-sm font-medium text-primary hover:underline">
      <ChevronLeft className="size-4.5" aria-hidden="true" />
      {children}
    </Link>
  );
}

interface DetailHeaderProps {
  amount: number;
  status: string;
  description: ReactNode;
  /** Buttons. */
  children?: ReactNode;
}

export function DetailHeader({ amount, status, description, children }: DetailHeaderProps) {
  return (
    <div className="mb-block flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-[2rem] leading-10">
            <Money paise={amount} />
          </h1>
          <StatusBadge status={status} className="h-6.5 text-[0.9375rem]" />
        </div>
        <p className="mt-1 text-[0.9375rem] text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {children}
        <TestModeLabel className="max-lg:hidden" />
      </div>
    </div>
  );
}
