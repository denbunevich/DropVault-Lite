import { z } from 'zod';
import { webhookSchema } from '@dropvault/shared';
import { AppError } from '../../core/errors';

export { webhookSchema };

export const paymentIdSchema = z.string().uuid();

export function paymentNotFound(): AppError {
  return new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
}

export function paymentNotPending(): AppError {
  return new AppError(
    409,
    'PAYMENT_NOT_PENDING',
    'Payment is no longer pending',
  );
}

export function reservationExpired(): AppError {
  return new AppError(
    409,
    'RESERVATION_EXPIRED',
    'Reservation has expired',
  );
}
