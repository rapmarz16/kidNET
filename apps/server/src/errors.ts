import type { ApiErrorBody } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function errorBody(code: string, message: string): ApiErrorBody {
  return { error: { code, message } };
}

export function describeZodError(error: ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
}

const CLIENT_ERROR_CODES: Readonly<Record<number, string>> = {
  405: 'method_not_allowed',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
};

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody('not_found', 'That page does not exist on KidNet')),
  );

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      if (error.statusCode >= 500) request.log.error(error);
      return reply.code(error.statusCode).send(errorBody(error.code, error.message));
    }
    if (error instanceof ZodError) {
      return reply.code(400).send(errorBody('bad_request', describeZodError(error)));
    }
    // Errors raised by Fastify itself, such as malformed JSON or an oversized body.
    if (error instanceof Error && 'statusCode' in error) {
      const status = Number(error.statusCode);
      if (status >= 400 && status < 500) {
        return reply
          .code(status)
          .send(errorBody(CLIENT_ERROR_CODES[status] ?? 'bad_request', error.message));
      }
    }
    request.log.error(error);
    return reply.code(500).send(errorBody('internal_error', 'Something went wrong'));
  });
}
