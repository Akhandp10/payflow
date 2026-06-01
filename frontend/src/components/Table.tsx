import { useState, type ReactNode } from 'react';
import type { Page } from '../api/types';
import { useApi } from '../lib/useApi';
import { Button, ErrorNote, Loading, LoadFailed } from './ui';

export interface Column<T> {
  /** Empty for a column of buttons. */
  label: string;
  cell: (row: T) => ReactNode;
  alignRight?: boolean;
}

interface TableProps<T> {
  rows: T[];
  columns: Column<T>[];
}

/**
 * A table on wide screens and a list of cards on phones, from the same HTML. The roles are
 * written out because browsers drop the table meaning when CSS changes how a table is displayed.
 */
export function Table<T extends { id: string }>({ rows, columns }: TableProps<T>) {
  return (
    <table role="table" className="block w-full text-sm md:table">
      <thead role="rowgroup" className="hidden md:table-header-group">
        <tr role="row" className="border-b border-stone-200 text-left text-stone-600">
          {columns.map((c, i) => (
            <th key={i} role="columnheader" scope="col" className={`px-4 py-3 font-medium ${c.alignRight ? 'text-right' : ''}`}>
              {c.label || <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block divide-y divide-stone-200 md:table-row-group">
        {rows.map((row) => (
          <tr key={row.id} role="row" className="block px-4 py-3 md:table-row md:px-0 md:py-0">
            {columns.map((c, i) => (
              <td
                key={i}
                role="cell"
                className={`flex items-center justify-between gap-4 py-1 md:table-cell md:px-4 md:py-3 ${c.alignRight ? 'md:text-right' : ''}`}
              >
                {c.label && (
                  <span aria-hidden="true" className="text-stone-600 md:hidden">
                    {c.label}
                  </span>
                )}
                <div className={c.label ? 'min-w-0 text-right md:[text-align:inherit]' : 'ml-auto'}>{c.cell(row)}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface PagedTableProps<T> {
  path: string;
  columns: Column<T>[];
  empty: ReactNode;
  /** Change this number to load the list again. */
  version?: number;
}

/** Loads one page of a list and shows its loading, error and empty states. */
export function PagedTable<T extends { id: string }>({ path, columns, empty, version = 0 }: PagedTableProps<T>) {
  const [page, setPage] = useState(0);
  // The backend ignores "v". A new value makes useApi load again after something changed.
  const { data, error, loading, reload } = useApi<Page<T>>(`${path}?page=${page}&size=20&v=${version}`);

  if (!data) {
    return <Panel>{error && !loading ? <LoadFailed message={error.message} onRetry={reload} /> : <Loading />}</Panel>;
  }
  if (data.items.length === 0 && page === 0) {
    return (
      <Panel>
        <div className="px-4 py-10 text-center text-stone-600">{empty}</div>
      </Panel>
    );
  }
  return (
    <>
      {error && <ErrorNote>{error.message}</ErrorNote>}
      <Panel>
        <Table rows={data.items} columns={columns} />
      </Panel>
      {(page > 0 || data.hasNext) && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
          <Button look="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Newer
          </Button>
          <span className="text-sm text-stone-600">Page {page + 1}</span>
          <Button look="secondary" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>
            Older
          </Button>
        </nav>
      )}
    </>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-stone-200 bg-white">{children}</div>;
}
