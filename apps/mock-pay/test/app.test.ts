import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildProviderApp } from '../src/app';

const API_URL = 'http://api.test';
const WEB_URL = 'http://web.test';

interface CapturedCall {
  url: string;
  init: RequestInit;
}

function stubFetch(): {
  fetchImpl: typeof fetch;
  calls: CapturedCall[];
} {
  const calls: CapturedCall[] = [];
  const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch;

  return { fetchImpl, calls };
}

describe('mock-pay provider', () => {
  it('returns ok from the health endpoint', async () => {
    const { fetchImpl } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });

  it('posts a success webhook and redirects after the browser pays', async () => {
    const { fetchImpl, calls } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    const response = await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'succeed' });

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(
      `${WEB_URL}/checkout/result?paymentId=pay_1`,
    );
    expect(calls).toHaveLength(1);

    const [call] = calls;
    expect(call.url).toBe(`${API_URL}/webhooks/payments`);
    expect(call.init.method).toBe('POST');
    expect(call.init.headers).toEqual({ 'content-type': 'application/json' });

    const body = JSON.parse(String(call.init.body));
    expect(body).toMatchObject({
      paymentId: 'pay_1',
      type: 'payment.succeeded',
    });
    expect(body.eventId).toEqual(expect.any(String));
    expect(body.occurredAt).toEqual(expect.any(String));
  });

  it('sends payment.failed for a failed payment', async () => {
    const { fetchImpl, calls } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'fail' });

    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      paymentId: 'pay_1',
      type: 'payment.failed',
    });
  });

  it('reuses the event id when the same payment is submitted twice', async () => {
    const { fetchImpl, calls } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'succeed' });
    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'succeed' });

    expect(calls).toHaveLength(2);
    const first = JSON.parse(String(calls[0].init.body));
    const second = JSON.parse(String(calls[1].init.body));
    expect(second.eventId).toBe(first.eventId);
  });

  it('reuses the event id for the same payment so retry is a duplicate', async () => {
    const { fetchImpl, calls } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'succeed' });
    await request(app).post('/pay/pay_1/retry');

    expect(calls).toHaveLength(2);
    const first = JSON.parse(String(calls[0].init.body));
    const retried = JSON.parse(String(calls[1].init.body));
    expect(retried.eventId).toBe(first.eventId);
    expect(retried.type).toBe('payment.succeeded');
  });

  it('mints a new event id when the outcome changes', async () => {
    const { fetchImpl, calls } = stubFetch();
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'fail' });
    await request(app)
      .post('/pay/pay_1')
      .type('form')
      .send({ outcome: 'succeed' });

    expect(calls).toHaveLength(2);
    const first = JSON.parse(String(calls[0].init.body));
    const second = JSON.parse(String(calls[1].init.body));
    expect(first.type).toBe('payment.failed');
    expect(second.type).toBe('payment.succeeded');
    expect(second.eventId).not.toBe(first.eventId);
  });

  it('renders the pay page from the public payment endpoint and escapes HTML', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          payment: {
            id: 'pay_1',
            amountCents: 2000,
            currency: 'USD',
            status: 'PENDING',
            offerName: '<script>alert(1)</script>',
            quantity: 2,
            reservationExpiresAt: '2026-12-10T12:05:00.000Z',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const app = buildProviderApp({
      apiUrl: API_URL,
      webUrl: WEB_URL,
      fetchImpl,
    });

    const response = await request(app).get(
      '/pay/pay_1?token=secret-token',
    );

    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledWith(
      `${API_URL}/api/public/payments/pay_1?token=secret-token`,
    );
    expect(response.text).not.toContain('<script>alert(1)</script>');
    expect(response.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(response.text).toContain('USD 20.00');
    expect(response.text).toContain('value="succeed"');
    expect(response.text).toContain('value="fail"');
    expect(response.text).toContain('action="/pay/pay_1/retry"');
    expect(response.text).toMatch(/retry webhook/i);
  });
});
