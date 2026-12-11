import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from '../App';

type MockResponse = readonly [status: number, body: unknown];

export function mockFetch(handlers: Record<string, MockResponse>) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      const raw =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const path = new URL(raw, 'http://localhost').pathname;
      const entry = handlers[path];

      if (!entry) {
        return new Response(
          JSON.stringify({
            error: { code: 'NOT_FOUND', message: `No mock for ${path}` },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      }

      const [status, body] = entry;
      const value = typeof body === 'function' ? body() : body;
      return new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    },
  );

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function renderRouter(initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>
        <AppRoutes />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
