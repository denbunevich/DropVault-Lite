import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from '../core/errors';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .status(error.statusCode)
        .send({ error: { code: error.code, message: error.message } });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body' },
      });
    }

    const { statusCode, code } = error as {
      statusCode?: unknown;
      code?: unknown;
    };
    if (
      typeof statusCode === 'number' &&
      statusCode >= 400 &&
      statusCode < 500
    ) {
      return reply.status(statusCode).send({
        error: {
          code: typeof code === 'string' ? code : 'BAD_REQUEST',
          message: error instanceof Error ? error.message : 'Bad request',
        },
      });
    }

    request.log.error(error);
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL', message: 'Internal error' } });
  });
}
