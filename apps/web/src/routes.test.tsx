import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderRouter } from './test/render';

describe('routes', () => {
  it('redirects an unauthenticated visitor to login', async () => {
    mockFetch({
      '/api/auth/me': [
        401,
        { error: { code: 'UNAUTHENTICATED', message: 'x' } },
      ],
    });
    renderRouter(['/purchases']);
    expect(
      await screen.findByRole('heading', { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it('logs in and lands on the offers page', async () => {
    mockFetch({
      '/api/auth/me': [
        401,
        { error: { code: 'UNAUTHENTICATED', message: 'x' } },
      ],
      '/api/auth/login': [200, { player: { id: 'p1', username: 'player1' } }],
      '/api/offers': [200, { offers: [] }],
    });
    renderRouter(['/login']);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/username/i), 'player1');
    await user.type(screen.getByLabelText(/password/i), 'dropvault123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByRole('heading', { name: /offers/i }),
    ).toBeInTheDocument();
  });

  it('redirects unknown paths to the offers page', async () => {
    mockFetch({
      '/api/auth/me': [200, { player: { id: 'p1', username: 'player1' } }],
    });
    renderRouter(['/no-such-page']);
    expect(
      await screen.findByRole('heading', { name: /offers/i }),
    ).toBeInTheDocument();
  });
});
