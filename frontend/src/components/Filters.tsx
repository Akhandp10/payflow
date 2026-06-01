import { Search, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { ListFilters, Range } from '@/lib/useListFilters';
import { statusText } from './basics';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { NativeSelect, NativeSelectOption } from './ui/native-select';

interface FiltersProps {
  filters: ListFilters;
  /** Leave out for lists that cannot be searched. */
  search?: string;
  statuses?: string[];
  children?: ReactNode;
}

const RANGE_NAMES: Record<Range, string> = {
  '': 'Any date',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  custom: 'Choose dates',
};

export function Filters({ filters, search, statuses, children }: FiltersProps) {
  return (
    <div role="search" className="mb-3 flex flex-wrap items-center gap-2">
      {search && <SearchField filters={filters} label={search} />}
      {statuses && (
        <NativeSelect
          aria-label="Status"
          className="bg-card"
          value={filters.status}
          onChange={(e) => filters.set({ status: e.target.value })}
        >
          <NativeSelectOption value="">Any status</NativeSelectOption>
          {statuses.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {statusText(status)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      <NativeSelect
        aria-label="Date"
        className="bg-card"
        value={filters.range}
        onChange={(e) => filters.set({ range: e.target.value, from: '', to: '' })}
      >
        {Object.entries(RANGE_NAMES).map(([value, name]) => (
          <NativeSelectOption key={value} value={value}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {filters.range === 'custom' && (
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="From"
            className="w-36 bg-card"
            max={filters.to || undefined}
            value={filters.from}
            onChange={(e) => filters.set({ from: e.target.value })}
          />
          <span aria-hidden="true">–</span>
          <Input
            type="date"
            aria-label="To"
            className="w-36 bg-card"
            min={filters.from || undefined}
            value={filters.to}
            onChange={(e) => filters.set({ to: e.target.value })}
          />
        </div>
      )}
      {filters.active && (
        <Button variant="ghost" onClick={filters.clear}>
          <X aria-hidden="true" />
          Clear
        </Button>
      )}
      {children && <div className="ml-auto">{children}</div>}
    </div>
  );
}

/** Waits until the user stops typing, so not every letter causes a request. */
function SearchField({ filters, label }: { filters: ListFilters; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // The filter changed in another way, such as "Clear" or the back button
    if (input.current && input.current.value.trim() !== filters.q) input.current.value = filters.q;
    return () => clearTimeout(timer.current);
  }, [filters.q]);
  return (
    <div className="relative w-full sm:w-72">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={100}
        className="bg-card pl-9"
        defaultValue={filters.q}
        onChange={(e) => {
          const q = e.target.value.trim();
          clearTimeout(timer.current);
          timer.current = setTimeout(() => filters.set({ q }), 300);
        }}
      />
    </div>
  );
}
