import type { OfferDto } from '@dropvault/shared';
import { Countdown } from './Countdown';

interface OfferCardProps {
  offer: OfferDto;
  onReserve: (offer: OfferDto) => void;
}

export function OfferCard({ offer, onReserve }: OfferCardProps) {
  const price = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: offer.currency,
  }).format(offer.priceCents / 100);
  const disabled = !offer.isLive || offer.availableUnits === 0;

  return (
    <article className="offer-card">
      <h2>{offer.name}</h2>
      <p className="offer-meta">
        {offer.game.name} · {offer.category}
      </p>
      <p className="offer-price">{price}</p>
      <p>{`${offer.availableUnits} left`}</p>
      <p className="offer-opens">
        Opens {new Date(offer.opensAt).toLocaleString()}
      </p>
      {!offer.isLive ? <Countdown targetIso={offer.opensAt} /> : null}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onReserve(offer)}
      >
        Reserve
      </button>
    </article>
  );
}
