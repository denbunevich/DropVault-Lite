import { randomUUID } from 'node:crypto';
import express, { type Express } from 'express';

interface PublicPayment {
  id: string;
  amountCents: number;
  currency: string;
  status: string;
  offerName: string;
  quantity: number;
  reservationExpiresAt: string;
}

type WebhookType = 'payment.succeeded' | 'payment.failed';

interface WebhookEvent {
  eventId: string;
  paymentId: string;
  type: WebhookType;
  occurredAt: string;
}

export interface ProviderDeps {
  apiUrl: string;
  webUrl: string;
  fetchImpl?: typeof fetch;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatAmount(amountCents: number, currency: string): string {
  return `${currency} ${(amountCents / 100).toFixed(2)}`;
}

function errorPage(message: string): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock payment error</title></head>
<body>
  <main>
    <h1>Mock payment provider</h1>
    <p>${escapeHtml(message)}</p>
  </main>
</body>
</html>`;
}

function payPage(paymentId: string, payment: PublicPayment): string {
  const action = `/pay/${encodeURIComponent(paymentId)}`;

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock payment</title></head>
<body>
  <main>
    <h1>Mock payment provider</h1>
    <dl>
      <dt>Offer</dt><dd>${escapeHtml(payment.offerName)}</dd>
      <dt>Quantity</dt><dd>${escapeHtml(String(payment.quantity))}</dd>
      <dt>Amount</dt><dd>${escapeHtml(
        formatAmount(payment.amountCents, payment.currency),
      )}</dd>
      <dt>Reservation expires</dt><dd>${escapeHtml(
        payment.reservationExpiresAt,
      )}</dd>
    </dl>
    <form method="post" action="${escapeHtml(action)}">
      <input type="hidden" name="outcome" value="succeed">
      <button type="submit">Succeed</button>
    </form>
    <form method="post" action="${escapeHtml(action)}">
      <input type="hidden" name="outcome" value="fail">
      <button type="submit">Fail</button>
    </form>
    <form method="post" action="${escapeHtml(`${action}/retry`)}">
      <button type="submit">Retry webhook (duplicate)</button>
    </form>
  </main>
</body>
</html>`;
}

export function buildProviderApp(deps: ProviderDeps): Express {
  const app = express();
  const doFetch = deps.fetchImpl ?? fetch;
  const events = new Map<string, WebhookEvent>();

  const resultUrl = (paymentId: string): string =>
    `${deps.webUrl}/checkout/result?paymentId=${encodeURIComponent(paymentId)}`;

  const sendWebhook = async (event: WebhookEvent): Promise<void> => {
    await doFetch(`${deps.apiUrl}/webhooks/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
    });
  };

  const createEvent = (paymentId: string, outcome: string): WebhookEvent => {
    const type =
      outcome === 'succeed' ? 'payment.succeeded' : 'payment.failed';
    const existing = events.get(paymentId);

    return {
      // Reuse the id only for the same outcome (resubmission/retry); a
      // changed outcome is a new provider event and must not be swallowed
      // as a duplicate of the previous one.
      eventId:
        existing?.eventId && existing.type === type
          ? existing.eventId
          : randomUUID(),
      paymentId,
      type,
      occurredAt: new Date().toISOString(),
    };
  };

  app.use(express.urlencoded({ extended: false }));

  app.get('/health', (_request, response) => {
    response.json({ ok: true });
  });

  app.get('/pay/:paymentId', async (request, response) => {
    const paymentId = request.params.paymentId;
    const token =
      typeof request.query.token === 'string' ? request.query.token : '';

    if (token.length === 0) {
      response.status(404).send(errorPage('Payment not found'));
      return;
    }

    const publicUrl = `${deps.apiUrl}/api/public/payments/${encodeURIComponent(
      paymentId,
    )}?token=${encodeURIComponent(token)}`;

    try {
      const apiResponse = await doFetch(publicUrl);
      if (!apiResponse.ok) {
        response.status(404).send(errorPage('Payment not found'));
        return;
      }

      const body = (await apiResponse.json()) as { payment: PublicPayment };
      response.send(payPage(paymentId, body.payment));
    } catch {
      response.status(502).send(errorPage('Payment provider is unavailable'));
    }
  });

  app.post('/pay/:paymentId', async (request, response) => {
    const paymentId = request.params.paymentId;
    const body = request.body as { outcome?: unknown } | undefined;
    const outcome = body?.outcome;

    if (outcome !== 'succeed' && outcome !== 'fail') {
      response.status(400).send(errorPage('Unknown payment outcome'));
      return;
    }

    const event = createEvent(paymentId, outcome);
    events.set(paymentId, event);

    try {
      await sendWebhook(event);
    } catch {
      response.status(502).send(errorPage('Payment provider is unavailable'));
      return;
    }

    response.redirect(302, resultUrl(paymentId));
  });

  app.post('/pay/:paymentId/retry', async (request, response) => {
    const paymentId = request.params.paymentId;
    const event = events.get(paymentId);

    if (!event) {
      response.status(404).send(errorPage('No payment attempt to retry'));
      return;
    }

    try {
      await sendWebhook(event);
    } catch {
      response.status(502).send(errorPage('Payment provider is unavailable'));
      return;
    }

    response.redirect(302, resultUrl(paymentId));
  });

  return app;
}
