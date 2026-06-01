import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ListFilters, Range } from '@/lib/useListFilters';
import { Segmented } from './Segmented';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { NativeSelect, NativeSelectOption } from './ui/native-select';

interface FiltersProps {
  filters: ListFilters;
  /** Leave out for lists that cannot be searched. */
  search?: string;
}

const RANGE_NAMES: Record<Range, string> = {
  '': 'Any date',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  custom: 'Choose dates',
};

export function Filters({ filters, search }: FiltersProps) {
  return (
    <div role="search" className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
      {search && <SearchField filters={filters} label={search} />}
      {filters.statuses.length > 0 && (
        <Segmented
          label="Status"
          look="separate"
          options={[{ value: '', name: 'All' }, ...filters.statuses]}
          value={filters.status}
          onChange={(status) => filters.set({ status })}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 md:ml-auto">
        {filters.active && (
          <Button variant="ghost" className="px-3" onClick={filters.clear}>
            <X aria-hidden="true" />
            Clear
          </Button>
        )}
        {filters.range === 'custom' && (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              aria-label="From"
              className="w-37 px-2.5 text-sm"
              max={filters.to || undefined}
              value={filters.from}
              onChange={(e) => filters.set({ from: e.target.value })}
            />
            <Input
              type="date"
              aria-label="To"
              className="w-37 px-2.5 text-sm"
              min={filters.from || undefined}
              value={filters.to}
              onChange={(e) => filters.set({ to: e.target.value })}
            />
          </div>
        )}
        <NativeSelect
          aria-label="Date"
          value={filters.range}
          onChange={(e) => filters.set({ range: e.target.value, from: '', to: '' })}
        >
          {Object.entries(RANGE_NAMES).map(([value, name]) => (
            <NativeSelectOption key={value} value={value}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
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
    <div className="w-full sm:w-72 xl:w-88">
      <Input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={100}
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
