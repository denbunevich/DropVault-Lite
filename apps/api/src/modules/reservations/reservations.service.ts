import type { Prisma, PrismaClient } from '@prisma/client';
import type { ReservationDto } from '@dropvault/shared';
import type { Clock } from '../../core/clock';
import { toOfferDto } from '../offers/offers.mapper';
import { ReservationRepository } from './reservations.repository';
import type { ReservationWithOffer } from './reservations.repository';

function toReservationDto(
  reservation: ReservationWithOffer,
  now: Date,
): ReservationDto {
  return {
    id: reservation.id,
    offer: toOfferDto(reservation.offer, now),
    quantity: reservation.quantity,
    status: reservation.status,
    expiresAt: reservation.expiresAt.toISOString(),
    createdAt: reservation.createdAt.toISOString(),
  };
}

export class ReservationService {
  private readonly repository: ReservationRepository;
  private readonly clock: Clock;
  private readonly ttlMinutes: number;

  constructor(deps: { db: PrismaClient; clock: Clock; ttlMinutes: number }) {
    this.repository = new ReservationRepository(deps.db);
    this.clock = deps.clock;
    this.ttlMinutes = deps.ttlMinutes;
  }

  async reserve(
    playerId: string,
    offerId: string,
    quantity: number,
  ): Promise<ReservationDto> {
    const now = this.clock.now();
    const reservation = await this.repository.reserve({
      playerId,
      offerId,
      quantity,
      ttlMinutes: this.ttlMinutes,
      now,
    });

    return toReservationDto(reservation, now);
  }

  async getForPlayer(id: string, playerId: string): Promise<ReservationDto | null> {
    const now = this.clock.now();
    const reservation = await this.repository.findForPlayer(id, playerId);
    return reservation ? toReservationDto(reservation, now) : null;
  }

  expireOfferInTx(
    tx: Prisma.TransactionClient,
    offerId: string,
    now: Date,
  ): Promise<number> {
    return this.repository.expireOfferInTx(tx, offerId, now);
  }

  expireDue(limit = 100): Promise<number> {
    return this.repository.expireDue(this.clock.now(), limit);
  }
}
