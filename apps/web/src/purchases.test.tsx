import type { OrderDto } from '@dropvault/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatPurchaseTime } from './pages/PurchasesPage';
import { mockFetch, renderRouter } from './test/render';

function order(overrides: Partial<OrderDto> = {}): OrderDto {
  return {
    id: 'ord1',
    offer: { id: 'o1', name: 'Alpha Blade', gameName: 'Nova Strike' },
    quantity: 2,
    amountCents: 2000,
    currency: 'USD',
    status: 'CONFIRMED',
    createdAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('PurchasesPage', () => {
  it('renders purchases with offer, quantity, time and status', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
      '/api/purchases': [
        200,
        {
          orders: [
            order({
              offer: { id: 'o1', name: 'Alpha Blade', gameName: 'Nova Strike' },
              quantity: 2,
              amountCents: 2000,
              status: 'CONFIRMED',
              createdAt: '2026-12-10T12:00:00.000Z',
            }),
          ],
        },
      ],
    });
    renderRouter(['/purchases']);

    expect(await screen.findByText('Alpha Blade')).toBeInTheDocument();
    expect(screen.getByText('Nova Strike')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText(/\$20/)).toBeInTheDocument();
    expect(screen.getByText(/confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/dec 10, 2026/i)).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
      '/api/purchases': [200, { orders: [] }],
    });
    renderRouter(['/purchases']);

    expect(
      await screen.findByText('No purchases yet.'),
    ).toBeInTheDocument();
  });
});

describe('formatPurchaseTime', () => {
  it('formats timestamps in UTC en-US', () => {
    expect(formatPurchaseTime('2026-12-10T12:00:00.000Z')).toBe(
      'Dec 10, 2026, 12:00 PM',
    );
  });
});
