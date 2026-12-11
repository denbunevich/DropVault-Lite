import type { OfferDto } from '@dropvault/shared';
import type { OfferWithGame } from './offers.repository';

export function toOfferDto(offer: OfferWithGame, now: Date): OfferDto {
  return {
    id: offer.id,
    slug: offer.slug,
    name: offer.name,
    game: { id: offer.game.id, slug: offer.game.slug, name: offer.game.name },
    category: offer.category,
    priceCents: offer.priceCents,
    currency: offer.currency,
    opensAt: offer.opensAt.toISOString(),
    stockUnits: offer.stockUnits,
    reservedUnits: offer.reservedUnits,
    soldUnits: offer.soldUnits,
    availableUnits: Math.max(
      0,
      offer.stockUnits - offer.reservedUnits - offer.soldUnits,
    ),
    isLive: offer.opensAt <= now,
  };
}
