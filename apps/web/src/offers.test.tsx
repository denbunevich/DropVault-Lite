import type { OfferDto } from '@dropvault/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { formatDuration } from './lib/time';
import { mockFetch, renderRouter } from './test/render';

function offerFixture(overrides: Partial<OfferDto> = {}): OfferDto {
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
    availableUnits: 7,
    isLive: true,
    ...overrides,
  };
}

function liveOffer(overrides: Partial<OfferDto> = {}): OfferDto {
  return offerFixture(overrides);
}

function upcomingOffer(overrides: Partial<OfferDto> = {}): OfferDto {
  return offerFixture({
    id: 'o2',
    slug: 'beta-box',
    name: 'Beta Box',
    isLive: false,
    availableUnits: 50,
    opensAt: new Date(Date.now() + 3_600_000).toISOString(),
    ...overrides,
  });
}

describe('OffersPage', () => {
  it('renders filters, live stock and an upcoming countdown', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
      '/api/games': [
        200,
        { games: [{ id: 'g1', slug: 'nova-strike', name: 'Nova Strike' }] },
      ],
      '/api/offers': [
        200,
        {
          offers: [
            liveOffer({ id: 'o1', name: 'Alpha Blade', availableUnits: 7, isLive: true }),
            upcomingOffer({
              id: 'o2',
              name: 'Beta Box',
              opensAt: new Date(Date.now() + 61_000).toISOString(),
            }),
          ],
        },
      ],
    });
    renderRouter(['/offers']);

    expect(await screen.findByText('Alpha Blade')).toBeInTheDocument();
    expect(screen.getByLabelText(/search/i)).toBeInTheDocument();
    expect(screen.getByText(/7 left/)).toBeInTheDocument();
    expect(screen.getByText(/opens in 00:01:0/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /reserve/i })[1]).toBeDisabled();
  });

  it('writes search and filters to the URL query', async () => {
    const fetchMock = mockFetch({
      '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
      '/api/games': [
        200,
        { games: [{ id: 'g1', slug: 'nova-strike', name: 'Nova Strike' }] },
      ],
      '/api/offers': [200, { offers: [] }],
    });
    renderRouter(['/offers']);

    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText(/search/i),
      'alpha',
    );
    await user.selectOptions(screen.getByLabelText(/game/i), 'g1');
    await user.selectOptions(screen.getByLabelText(/category/i), 'SKIN');
    await user.click(screen.getByLabelText(/live only/i));
    fireEvent.change(screen.getByLabelText(/opens from/i), {
      target: { value: '2026-12-10T12:00' },
    });
    fireEvent.change(screen.getByLabelText(/opens to/i), {
      target: { value: '2026-12-11T12:00' },
    });

    await waitFor(
      () => {
        const calls = fetchMock.mock.calls.map((call) => String(call[0]));
        const offersCalls = calls.filter((url) =>
          url.startsWith('/api/offers'),
        );
        const lastUrl = offersCalls.at(-1) ?? '';
        const params = new URL(lastUrl, 'http://localhost').searchParams;

        expect(params.get('search')).toBe('alpha');
        expect(params.get('gameId')).toBe('g1');
        expect(params.get('category')).toBe('SKIN');
        expect(params.get('opensFrom')).toBe('2026-12-10T12:00');
        expect(params.get('opensTo')).toBe('2026-12-11T12:00');
        expect(params.get('liveOnly')).toBe('true');
      },
      { timeout: 3000 },
    );
  });
});

describe('formatDuration', () => {
  it('formats zero as 00:00:00', () => {
    expect(formatDuration(0)).toBe('00:00:00');
  });

  it('formats one hour, one minute and one second', () => {
    expect(formatDuration(3_661_000)).toBe('01:01:01');
  });
});
