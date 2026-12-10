import { z } from 'zod';

export type OfferCategory = 'CURRENCY_PACK' | 'SKIN' | 'BUNDLE';
export type ReservationStatus = 'ACTIVE' | 'CONFIRMED' | 'EXPIRED';
export type OrderStatus = 'CONFIRMED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'LATE_SUCCEEDED';

export interface PlayerDto { id: string; username: string }
export interface GameDto { id: string; slug: string; name: string }
export interface OfferDto {
  id: string; slug: string; name: string; game: GameDto; category: OfferCategory;
  priceCents: number; currency: string; opensAt: string;
  stockUnits: number; reservedUnits: number; soldUnits: number;
  availableUnits: number; isLive: boolean;
}
export interface ReservationDto {
  id: string; offer: OfferDto; quantity: number; status: ReservationStatus;
  expiresAt: string; createdAt: string;
}
export interface PaymentDto {
  id: string; reservationId: string; amountCents: number; currency: string;
  status: PaymentStatus; payUrl: string;
}
export interface PaymentStatusDto { id: string; status: PaymentStatus; orderId: string | null }
export interface PublicPaymentDto {
  id: string; amountCents: number; currency: string; status: PaymentStatus;
  offerName: string; quantity: number; reservationExpiresAt: string;
}
export interface OrderDto {
  id: string; offer: { id: string; name: string; gameName: string };
  quantity: number; amountCents: number; currency: string;
  status: OrderStatus; createdAt: string;
}
export interface ApiErrorBody { error: { code: string; message: string } }

export const loginSchema = z.object({
  username: z.string().min(1).max(50),
  password: z.string().min(1).max(100),
});

export const reserveSchema = z.object({
  offerId: z.string().uuid(),
  quantity: z.number().int().min(1).max(3),
});

export const webhookSchema = z.object({
  eventId: z.string().min(1),
  paymentId: z.string().uuid(),
  type: z.enum(['payment.succeeded', 'payment.failed']),
  occurredAt: z.string().datetime(),
});
