import { cn } from 'cn';

interface Option<T> {
  value: T;
  name: string;
}

interface SegmentedProps<T> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** "joined" looks like one switch, "separate" like a row of buttons. */
  look?: 'joined' | 'separate';
}

/** A small choice where all options stay visible. */
export function Segmented<T extends string | number>({ label, options, value, onChange, look = 'joined' }: SegmentedProps<T>) {
  const joined = look === 'joined';
  return (
    <div role="group" aria-label={label} className={cn('flex', joined ? 'rounded-md bg-neutral p-1' : 'flex-wrap gap-1.5')}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              'text-sm font-medium transition-colors',
              joined ? 'h-9 rounded-[7px] px-3.5' : 'h-11 rounded-md border px-3.5',
              joined && (on ? 'bg-segment-on' : 'text-foreground hover:bg-segment-on/50'),
              !joined && (on ? 'border-primary bg-success-bg text-success' : 'text-foreground hover:bg-neutral'),
            )}
          >
            {option.name}
          </button>
        );
      })}
    </div>
  );
}
