import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { OfferDto, ReservationDto } from '@dropvault/shared';
import { api, RequestError } from '../api/client';
import { navigateToExternal } from '../lib/navigation';
import { Countdown } from './Countdown';

interface ReserveDialogProps {
  offer: OfferDto;
  onClose: () => void;
}

function formatPrice(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

function errorMessage(caught: unknown): string {
  return caught instanceof RequestError
    ? caught.message
    : 'Something went wrong. Please try again.';
}

export function ReserveDialog({ offer, onClose }: ReserveDialogProps) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(1);
  const [reservation, setReservation] = useState<ReservationDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshOffers(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['offers'] });
  }

  async function handleReserve(): Promise<void> {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
      setError('Quantity must be between 1 and 3.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const created = await api.reserve(offer.id, quantity);
      setReservation(created);
      void refreshOffers();
    } catch (caught) {
      if (
        caught instanceof RequestError &&
        caught.code === 'NOT_ENOUGH_STOCK'
      ) {
        setError('Not enough units — try a smaller quantity');
        void refreshOffers();
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handlePayNow(): Promise<void> {
    if (!reservation) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const payment = await api.startPayment(reservation.id);
      navigateToExternal(payment.payUrl);
    } catch (caught) {
      if (
        caught instanceof RequestError &&
        caught.code === 'RESERVATION_EXPIRED'
      ) {
        setError(
          'This reservation has expired, so it can no longer be paid for.',
        );
        await refreshOffers();
        onClose();
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="dialog-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Reserve ${offer.name}`}
      >
        <h2>Reserve {offer.name}</h2>

        {error ? (
          <p className="form-alert" role="alert">
            {error}
          </p>
        ) : null}

        {reservation ? (
          <>
            <p>{`Reservation ${reservation.id}`}</p>
            <Countdown targetIso={reservation.expiresAt} prefix="Expires in" />
            <div className="dialog-actions">
              <button type="button" onClick={onClose} disabled={busy}>
                Close
              </button>
              <button type="button" onClick={handlePayNow} disabled={busy}>
                Pay now
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="filter-field">
              <label htmlFor="reserve-quantity">Quantity</label>
              <select
                id="reserve-quantity"
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              >
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
              </select>
            </div>
            <p className="dialog-total">
              {`Total ${formatPrice(offer.priceCents * quantity, offer.currency)}`}
            </p>
            <div className="dialog-actions">
              <button type="button" onClick={onClose} disabled={busy}>
                Close
              </button>
              <button type="button" onClick={handleReserve} disabled={busy}>
                Reserve
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
