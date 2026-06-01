import { tableFeatures, useTable, type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, SearchX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from 'cn';
import type { Page } from '@/api/types';
import { useRead } from '@/lib/query';
import type { ListFilters } from '@/lib/useListFilters';
import { EmptyState, LoadFailed, Notice, Panel } from './basics';
import { Button } from './ui/button';
import { Skeleton } from './ui/skeleton';

const PAGE_SIZE = 20;

/** The server filters, sorts and pages, so the table needs no features of its own for that. */
export const features = tableFeatures({ columnMeta: {} as { alignRight?: boolean } });

type AnyRow = { id: string | number };
export type Columns<T extends AnyRow> = ColumnDef<typeof features, T>[];

/**
 * A table on wide screens and a list of cards on phones, from the same HTML. The roles are
 * written out because browsers drop the table meaning when CSS changes how a table is displayed.
 */
export function DataTable<T extends AnyRow>({ label, rows, columns }: { label: string; rows: T[]; columns: Columns<T> }) {
  const table = useTable({ features, data: rows, columns, getRowId: (row) => String(row.id) });
  return (
    <table role="table" aria-label={label} className="block w-full text-sm md:table">
      <thead role="rowgroup" className="hidden md:table-header-group">
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id} role="row" className="border-b text-left text-muted-foreground">
            {group.headers.map((header) => (
              <th
                key={header.id}
                role="columnheader"
                scope="col"
                className={cn('px-4 py-2.5 font-medium', header.column.columnDef.meta?.alignRight && 'text-right')}
              >
                {header.column.columnDef.header ? (
                  <table.FlexRender header={header} />
                ) : (
                  <span className="sr-only">Actions</span>
                )}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody role="rowgroup" className="block divide-y md:table-row-group">
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id} role="row" className="block px-4 py-3 transition-colors hover:bg-muted/50 md:table-row md:p-0">
            {row.getAllCells().map((cell) => {
              const { header, meta } = cell.column.columnDef;
              return (
                <td
                  key={cell.id}
                  role="cell"
                  className={cn(
                    'flex min-h-7 items-center justify-between gap-4 empty:hidden md:table-cell md:px-4 md:py-2.5',
                    meta?.alignRight && 'md:text-right',
                  )}
                >
                  {typeof header === 'string' && header && (
                    <span aria-hidden="true" className="text-muted-foreground md:hidden">
                      {header}
                    </span>
                  )}
                  <div className={cn('min-w-0', header ? 'text-right md:[text-align:inherit]' : 'ml-auto')}>
                    <table.FlexRender cell={cell} />
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface PagedTableProps<T extends AnyRow> {
  label: string;
  path: string;
  filters: ListFilters;
  columns: Columns<T>;
  /** Shown when there is nothing yet, not even without filters. */
  empty: { icon: LucideIcon; title: string; text: ReactNode };
}

/** One page of a list from the server, with its loading, error, empty and "nothing found" states. */
export function PagedTable<T extends AnyRow>({ label, path, filters, columns, empty }: PagedTableProps<T>) {
  const { page, query, setPage } = filters;
  const { data, error, isPlaceholderData, refetch } = useRead<Page<T>>(
    `${path}?page=${page}&size=${PAGE_SIZE}${query && `&${query}`}`,
  );

  if (!data) {
    return <Panel>{error ? <LoadFailed error={error} onRetry={refetch} /> : <TableSkeleton />}</Panel>;
  }
  if (data.items.length === 0) {
    return (
      <Panel>
        {filters.active || page > 0 ? (
          <EmptyState icon={SearchX} title="Nothing found">
            <p className="mb-3">No entries match these filters.</p>
            <Button variant="outline" onClick={filters.clear}>
              Clear filters
            </Button>
          </EmptyState>
        ) : (
          <EmptyState icon={empty.icon} title={empty.title}>
            {empty.text}
          </EmptyState>
        )}
      </Panel>
    );
  }
  const first = page * PAGE_SIZE + 1;
  return (
    <>
      {error && (
        <Notice kind="error" className="mb-3">
          This list could not be updated. {error.message}
        </Notice>
      )}
      <Panel className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
        <DataTable label={label} rows={data.items} columns={columns} />
      </Panel>
      <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-3 text-sm">
        <p role="status" className="text-muted-foreground">
          {first}–{first + data.items.length - 1} of {data.total.toLocaleString('en-IN')}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft aria-hidden="true" />
            Newer
          </Button>
          <Button variant="outline" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>
            Older
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </nav>
    </>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-6 px-4 py-3">
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="h-4 w-1/5" />
        </div>
      ))}
    </div>
  );
}
