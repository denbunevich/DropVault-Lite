import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, RequestError } from './client';

interface CapturedCall {
  url: string;
  init?: RequestInit;
}

function stubFetch(makeResponse: () => Response): CapturedCall[] {
  const calls: CapturedCall[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      calls.push({ url, init });
      return makeResponse();
    },
  );

  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('does not send a JSON content-type for bodyless POSTs', async () => {
    const calls = stubFetch(() =>
      jsonResponse(201, {
        payment: {
          id: 'pay1',
          reservationId: 'r1',
          amountCents: 2000,
          currency: 'USD',
          status: 'PENDING',
          payUrl: 'http://localhost:4001/pay/pay1?token=t',
        },
      }),
    );

    await api.startPayment('r1');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('/api/reservations/r1/payment');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBeUndefined();
    expect(
      new Headers(calls[0]?.init?.headers).get('content-type'),
    ).toBeNull();
  });

  it('sends a JSON content-type and body when there is a payload', async () => {
    const calls = stubFetch(() =>
      jsonResponse(200, { player: { id: 'p1', username: 'player1' } }),
    );

    await api.login('player1', 'dropvault123');

    expect(calls).toHaveLength(1);
    expect(
      new Headers(calls[0]?.init?.headers).get('content-type'),
    ).toBe('application/json');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      username: 'player1',
      password: 'dropvault123',
    });
  });

  it('throws a RequestError with status and code on error responses', async () => {
    stubFetch(() =>
      jsonResponse(409, {
        error: { code: 'NOT_ENOUGH_STOCK', message: 'Not enough stock' },
      }),
    );

    let caught: unknown;
    try {
      await api.reserve('o1', 3);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(RequestError);
    expect(caught).toMatchObject({
      status: 409,
      code: 'NOT_ENOUGH_STOCK',
      message: 'Not enough stock',
    });
  });
});
