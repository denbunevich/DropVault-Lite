import type {
  GameDto,
  OfferCategory,
  OfferDto,
  OrderDto,
  PaymentDto,
  PaymentStatusDto,
  PlayerDto,
  ReservationDto,
} from '@dropvault/shared';

export class RequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RequestError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { headers, ...rest } = init ?? {};
  const mergedHeaders = new Headers(headers);
  if (rest.body !== undefined && rest.body !== null) {
    mergedHeaders.set('content-type', 'application/json');
  }

  const response = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: mergedHeaders,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    let message = response.statusText || 'Request failed';

    try {
      const body = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      // Keep the defaults when the body is not the usual error shape.
    }

    throw new RequestError(response.status, code, message);
  }

  return (await response.json()) as T;
}

export interface OfferFilters {
  search?: string;
  gameId?: string;
  category?: OfferCategory;
  opensFrom?: string;
  opensTo?: string;
  liveOnly?: boolean;
}

function offersPath(filters: OfferFilters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.gameId) params.set('gameId', filters.gameId);
  if (filters.category) params.set('category', filters.category);
  if (filters.opensFrom) params.set('opensFrom', filters.opensFrom);
  if (filters.opensTo) params.set('opensTo', filters.opensTo);
  if (filters.liveOnly !== undefined) {
    params.set('liveOnly', String(filters.liveOnly));
  }

  const query = params.toString();
  return query ? `/api/offers?${query}` : '/api/offers';
}

export const api = {
  async me(): Promise<PlayerDto> {
    const data = await request<{ player: PlayerDto }>('/api/auth/me');
    return data.player;
  },

  async login(username: string, password: string): Promise<PlayerDto> {
    const data = await request<{ player: PlayerDto }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    return data.player;
  },

  async logout(): Promise<void> {
    await request<void>('/api/auth/logout', { method: 'POST' });
  },

  async games(): Promise<GameDto[]> {
    const data = await request<{ games: GameDto[] }>('/api/games');
    return data.games;
  },

  async offers(filters: OfferFilters = {}): Promise<OfferDto[]> {
    const data = await request<{ offers: OfferDto[] }>(offersPath(filters));
    return data.offers;
  },

  async reserve(
    offerId: string,
    quantity: number,
  ): Promise<ReservationDto> {
    const data = await request<{ reservation: ReservationDto }>(
      '/api/reservations',
      {
        method: 'POST',
        body: JSON.stringify({ offerId, quantity }),
      },
    );
    return data.reservation;
  },

  async startPayment(reservationId: string): Promise<PaymentDto> {
    const data = await request<{ payment: PaymentDto }>(
      `/api/reservations/${reservationId}/payment`,
      { method: 'POST' },
    );
    return data.payment;
  },

  async paymentStatus(paymentId: string): Promise<PaymentStatusDto> {
    const data = await request<{ payment: PaymentStatusDto }>(
      `/api/payments/${paymentId}/status`,
    );
    return data.payment;
  },

  async purchases(): Promise<OrderDto[]> {
    const data = await request<{ orders: OrderDto[] }>('/api/purchases');
    return data.orders;
  },
};
