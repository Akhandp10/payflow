import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import type { Day } from '@/api/types';
import { formatPaise } from '@/lib/money';
import { formatDay, formatLongDay, formatWeekday, toDay } from '@/lib/time';
import { Money } from './basics';

const TEXT = { fill: 'var(--muted)', fontSize: 13 };

/** Short labels only: 42.5k is 42,500 rupees and 1.2L is 1,20,000. The tooltip and table are exact. */
function short(paise: number): string {
  const rupees = paise / 100;
  if (rupees === 0) return '';
  if (rupees >= 100_000) return `${(rupees / 100_000).toFixed(1)}L`;
  return rupees >= 1_000 ? `${(rupees / 1_000).toFixed(1)}k` : String(Math.round(rupees));
}

export default function VolumeChart({ days }: { days: Day[] }) {
  const today = toDay(new Date());
  const week = days.length <= 7;
  const label = (day: string) => (day === today ? 'Today' : week ? formatWeekday(day) : formatDay(day));
  // Counted back from the last day, so the distance between two labels is always the same
  const labelled = days.filter((_, i) => week || (days.length - 1 - i) % 5 === 0).map((d) => d.date);

  if (days.every((d) => d.volume === 0)) {
    return <p className="grid h-72 place-items-center text-muted-foreground">No successful payments in this period.</p>;
  }
  return (
    <>
      {/* The table below has the same numbers for screen readers */}
      <div className="h-72" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 24, right: week ? 4 : 18, bottom: 0, left: 4 }} barCategoryGap={week ? '16%' : 3} accessibilityLayer={false}>
            <XAxis
              dataKey="date"
              ticks={labelled}
              interval={0}
              tick={(props) => <DayLabel {...props} long={label(String(props.payload.value))} />}
              tickMargin={8}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
            />
            <Tooltip content={DayTooltip} cursor={{ fill: 'var(--neutral)', stroke: 'none' }} isAnimationActive={false} />
            <Bar dataKey="volume" radius={[5, 5, 0, 0]} maxBarSize={68} isAnimationActive={false}>
              {days.map((d) => (
                <Cell key={d.date} fill={d.date === today ? 'var(--accent)' : 'var(--chart-bar)'} />
              ))}
              {week && <LabelList dataKey="volume" position="top" offset={9} formatter={(v) => short(Number(v))} {...TEXT} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm">
        <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground hover:text-foreground">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-md border" tabIndex={0} role="region" aria-label="Volume per day">
          <table className="w-full">
            <thead className="sticky top-0 bg-surface-head text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Day</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Payments</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-row-border">
              {days.toReversed().map((day) => (
                <tr key={day.date}>
                  <td className="px-3 py-2">{formatLongDay(day.date)}</td>
                  <td className="px-3 py-2 text-right"><Money paise={day.volume} /></td>
                  <td className="money px-3 py-2 text-right">{day.succeeded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

interface DayLabelProps {
  x: number | string;
  y: number | string;
  long: string;
}

/** Phones have no room for "Wed 23" under each bar, so there it is only "Wed". */
function DayLabel({ x, y, long }: DayLabelProps) {
  const short = /^[A-Z]/.test(long) ? long.split(' ')[0] : long;
  return (
    <g transform={`translate(${x},${y})`} {...TEXT} textAnchor="middle">
      <text dy="0.71em" className="max-sm:hidden">{long}</text>
      <text dy="0.71em" className="sm:hidden">{short}</text>
    </g>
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
