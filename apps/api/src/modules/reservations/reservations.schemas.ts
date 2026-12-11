import { z } from 'zod';
import { AppError } from '../../core/errors';

export const reservationIdSchema = z.string().uuid();

export function invalidQuantity(): AppError {
  return new AppError(
    400,
    'INVALID_QUANTITY',
    'Quantity must be an integer between 1 and 3',
  );
}

export function reservationNotFound(): AppError {
  return new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
}
