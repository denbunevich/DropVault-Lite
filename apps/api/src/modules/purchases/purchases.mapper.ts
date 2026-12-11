import type { OrderDto } from '@dropvault/shared';
import type { OrderWithOfferGame } from './purchases.repository';

export function toOrderDto(order: OrderWithOfferGame): OrderDto {
  return {
    id: order.id,
    offer: {
      id: order.offer.id,
      name: order.offer.name,
      gameName: order.offer.game.name,
    },
    quantity: order.quantity,
    amountCents: order.amountCents,
    currency: order.currency,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
  };
}
