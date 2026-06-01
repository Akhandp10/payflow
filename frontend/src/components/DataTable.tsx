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

interface DataTableProps<T extends AnyRow> {
  label: string;
  rows: T[];
  columns: Columns<T>;
  /** One value per column, in bold under the rows. */
  totals?: ReactNode[];
  /** Higher rows, for long lists. */
  roomy?: boolean;
}

/**
 * A table on wide screens and a list of cards on phones, from the same HTML. The roles are
 * written out because browsers drop the table meaning when CSS changes how a table is displayed.
 */
export function DataTable<T extends AnyRow>({ label, rows, columns, totals, roomy = false }: DataTableProps<T>) {
  const table = useTable({ features, data: rows, columns, getRowId: (row) => String(row.id) });
  return (
    <table role="table" aria-label={label} className="block w-full text-[0.9375rem] md:table">
      <thead role="rowgroup" className="hidden md:table-header-group">
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id} role="row" className="border-b bg-surface-head text-left text-sm text-muted-foreground">
            {group.headers.map((header) => (
              <th
                key={header.id}
                role="columnheader"
                scope="col"
                className={cn('px-5 py-2.5 font-medium', header.column.columnDef.meta?.alignRight && 'text-right')}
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
      <tbody role="rowgroup" className="block md:table-row-group">
        {table.getRowModel().rows.map((row) => (
          <tr
            key={row.id}
            role="row"
            className="block border-t border-row-border px-5 py-3 transition-colors first:border-t-0 hover:bg-surface-head md:table-row md:p-0"
          >
            {row.getAllCells().map((cell) => {
              const { header, meta } = cell.column.columnDef;
              return (
                <Cell key={cell.id} header={header} alignRight={meta?.alignRight} roomy={roomy}>
                  <table.FlexRender cell={cell} />
                </Cell>
              );
            })}
          </tr>
        ))}
      </tbody>
      {totals && (
        <tfoot role="rowgroup" className="block md:table-footer-group">
          <tr role="row" className="block border-t bg-surface-head px-5 py-3 font-semibold md:table-row md:p-0">
            {columns.map(({ id, header, meta }, i) => (
              <Cell key={id} header={i === 0 ? '' : header} alignRight={meta?.alignRight} first={i === 0}>
                {totals[i]}
              </Cell>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

interface CellProps {
  header: unknown;
  alignRight: boolean | undefined;
  first?: boolean;
  roomy?: boolean;
  children: ReactNode;
}

function Cell({ header, alignRight, first = false, roomy = false, children }: CellProps) {
  return (
    <td
      role="cell"
      className={cn(
        'flex min-h-8 items-center justify-between gap-4 has-[>div:empty]:hidden md:table-cell md:px-5 md:py-2.5 md:has-[>div:empty]:table-cell',
        roomy && 'md:py-3.5',
        alignRight && 'md:text-right',
      )}
    >
      {typeof header === 'string' && header && (
        <span aria-hidden="true" className="text-sm text-muted-foreground md:hidden">
          {header}
        </span>
      )}
      <div className={cn('min-w-0', header ? 'text-right md:[text-align:inherit]' : !first && 'ml-auto')}>{children}</div>
    </td>
  );
}

interface PagedTableProps<T extends AnyRow> {
  label: string;
  path: string;
  filters: ListFilters;
  columns: Columns<T>;
  /** The search and filters, shown above the rows. */
  toolbar: ReactNode;
  /** Shown when there is nothing yet, not even without filters. */
  empty: { icon: LucideIcon; title: string; text: ReactNode };
}

/** One page of a list from the server, with its loading, error, empty and "nothing found" states. */
export function PagedTable<T extends AnyRow>({ label, path, filters, columns, toolbar, empty }: PagedTableProps<T>) {
  const { page, query, setPage } = filters;
  const { data, error, isPlaceholderData, refetch } = useRead<Page<T>>(
    `${path}?page=${page}&size=${PAGE_SIZE}${query && `&${query}`}`,
  );
  const first = page * PAGE_SIZE + 1;

  return (
    <Panel>
      <div className="border-b px-5 py-4">{toolbar}</div>
      {data && error && (
        <Notice kind="error" className="m-4">
          This list could not be updated. {error.message}
        </Notice>
      )}
      {!data ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <TableSkeleton />
        )
      ) : data.items.length > 0 ? (
        <div className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
          <DataTable label={label} rows={data.items} columns={columns} roomy />
        </div>
      ) : filters.active || page > 0 ? (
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
      {data && data.items.length > 0 && (
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-t px-5 py-2 text-[0.9375rem] text-muted-foreground">
          <p role="status">
            {first}–{first + data.items.length - 1} of {data.total.toLocaleString('en-IN')}
          </p>
          {page > 0 || data.hasNext ? (
            <nav aria-label="Pages" className="flex gap-2 text-foreground">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft aria-hidden="true" />
                Newer
              </Button>
              <Button variant="outline" size="sm" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>
                Older
                <ChevronRight aria-hidden="true" />
              </Button>
            </nav>
          ) : (
            <p>Newest first</p>
          )}
        </div>
      )}
    </Panel>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-row-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-6 px-5 py-4">
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="h-4 w-1/5" />
        </div>
      ))}
    </div>
  );
}
