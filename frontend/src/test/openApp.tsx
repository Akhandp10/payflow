import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '@/App';
import { queryClient } from '@/lib/query';

/** Opens the whole app at an address, like a browser would. */
export function openApp(path: string) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const click = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
