import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Day } from '@/api/types';
import { formatPaise } from '@/lib/money';
import { formatDay, formatLongDay } from '@/lib/time';
import { Money } from './basics';

const AXIS = { fill: 'var(--muted-foreground)', fontSize: 12 };
/** Short labels for the axis only: ₹1.2L is 1,20,000 rupees. Exact amounts are in the tooltip and table. */
const SHORT = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

export default function VolumeChart({ days }: { days: Day[] }) {
  if (days.every((d) => d.volume === 0)) {
    return <p className="grid h-40 place-items-center text-sm text-muted-foreground">No successful payments in this period.</p>;
  }
  return (
    <>
      {/* The table below has the same numbers for screen readers */}
      <div className="h-64" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tickFormatter={formatDay} tick={AXIS} tickLine={false} axisLine={{ stroke: 'var(--border)' }} minTickGap={32} />
            <YAxis tickFormatter={(paise: number) => `₹${SHORT.format(paise / 100)}`} tick={AXIS} tickLine={false} axisLine={false} width={52} />
            <Tooltip content={DayTooltip} cursor={{ fill: 'var(--muted)', stroke: 'none' }} isAnimationActive={false} />
            <Bar dataKey="volume" fill="var(--chart)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground hover:text-foreground">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-md border" tabIndex={0} role="region" aria-label="Volume per day">
          <table className="w-full">
            <thead className="sticky top-0 bg-muted text-left">
              <tr>
                <th scope="col" className="px-3 py-1.5 font-medium">Day</th>
                <th scope="col" className="px-3 py-1.5 text-right font-medium">Volume</th>
                <th scope="col" className="px-3 py-1.5 text-right font-medium">Payments</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {days.toReversed().map((day) => (
                <tr key={day.date}>
                  <td className="px-3 py-1.5">{formatLongDay(day.date)}</td>
                  <td className="px-3 py-1.5 text-right"><Money paise={day.volume} /></td>
                  <td className="money px-3 py-1.5 text-right">{day.succeeded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function DayTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: Day }[] }) {
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg">
      <p className="text-muted-foreground">{formatLongDay(day.date)}</p>
      <p className="money font-semibold">{formatPaise(day.volume)}</p>
      <p className="text-muted-foreground">
        {day.succeeded} succeeded, {day.failed} failed
      </p>
    </div>
  );
}
