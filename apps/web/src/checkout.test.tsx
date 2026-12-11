import type { OfferDto, ReservationDto } from '@dropvault/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { navigateToExternal } from './lib/navigation';
import { mockFetch, renderRouter } from './test/render';

vi.mock('./lib/navigation', () => ({
  navigateToExternal: vi.fn(),
}));

const navigateMock = vi.mocked(navigateToExternal);

function liveOffer(overrides: Partial<OfferDto> = {}): OfferDto {
  return {
    id: 'o1',
    slug: 'alpha-blade',
    name: 'Alpha Blade',
    game: { id: 'g1', slug: 'nova-strike', name: 'Nova Strike' },
    category: 'SKIN',
    priceCents: 1000,
    currency: 'USD',
    opensAt: new Date(Date.now() - 60_000).toISOString(),
    stockUnits: 50,
    reservedUnits: 0,
    soldUnits: 0,
    availableUnits: 5,
    isLive: true,
    ...overrides,
  };
}

function reservation(
  overrides: Partial<ReservationDto> = {},
): ReservationDto {
  return {
    id: 'r1',
    offer: liveOffer(),
    quantity: 1,
    status: 'ACTIVE',
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  };
}

const PLAYER = { id: 'p1', username: 'player1' };
const GAMES = [{ id: 'g1', slug: 'nova-strike', name: 'Nova Strike' }];

describe('checkout', () => {
  it('reserves 1-3 units and navigates to the mock pay page', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: PLAYER }],
      '/api/games': [200, { games: GAMES }],
      '/api/offers': [
        200,
        { offers: [liveOffer({ priceCents: 1000, availableUnits: 5 })] },
      ],
      '/api/reservations': [
        201,
        {
          reservation: reservation({
            quantity: 2,
            expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
          }),
        },
      ],
      '/api/reservations/r1/payment': [
        201,
        {
          payment: {
            id: 'pay1',
            reservationId: 'r1',
            amountCents: 2000,
            currency: 'USD',
            status: 'PENDING',
            payUrl: 'http://localhost:4001/pay/pay1?token=t',
          },
        },
      ],
    });
    renderRouter(['/offers']);

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: /reserve/i }),
    );
    await user.selectOptions(screen.getByLabelText(/quantity/i), '2');
    expect(screen.getByText(/2,000|\$20/)).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /reserve/i,
      }),
    );

    expect(await screen.findByText(/expires in/i)).toBeInTheDocument();
    expect(screen.getByText(/r1/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /pay now/i }));
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith(
        'http://localhost:4001/pay/pay1?token=t',
      ),
    );
  });

  it('shows an all-or-nothing error when stock ran out', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: PLAYER }],
      '/api/games': [200, { games: GAMES }],
      '/api/offers': [200, { offers: [liveOffer()] }],
      '/api/reservations': [
        409,
        { error: { code: 'NOT_ENOUGH_STOCK', message: 'Not enough stock' } },
      ],
    });
    renderRouter(['/offers']);

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: /reserve/i }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /reserve/i,
      }),
    );

    expect(
      await screen.findByText(/not enough units/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/expires in/i)).toBeNull();
    expect(screen.getByLabelText(/quantity/i)).toBeInTheDocument();
  });

  it('polls payment status until the webhook confirms the order', async () => {
    let statusCalls = 0;
    mockFetch({
      '/api/auth/me': [200, { player: PLAYER }],
      '/api/payments/pay1/status': [
        200,
        () => {
          statusCalls += 1;
          return statusCalls === 1
            ? { payment: { id: 'pay1', status: 'PENDING', orderId: null } }
            : {
                payment: {
                  id: 'pay1',
                  status: 'SUCCEEDED',
                  orderId: 'ord1',
                },
              };
        },
      ],
    });
    renderRouter(['/checkout/result?paymentId=pay1']);

    expect(
      await screen.findByText(/waiting for payment confirmation/i),
    ).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText(/order confirmed/i)).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.getByText(/ord1/)).toBeInTheDocument();
    expect(statusCalls).toBe(2);
  });
});
