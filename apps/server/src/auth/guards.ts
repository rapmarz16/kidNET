import type { FastifyRequest } from 'fastify';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import type { AuthSession } from './sessions.js';

export type ChildAuth = Extract<AuthSession, { role: 'child' }>;
export type CaregiverAuth = Extract<AuthSession, { role: 'caregiver' }>;

function requireSession(ctx: AppContext, request: FastifyRequest): AuthSession {
  const session = ctx.sessions.authenticate(request);
  if (!session) throw new ApiError(401, 'unauthenticated', 'Please sign in');
  return session;
}

export function requireChild(ctx: AppContext, request: FastifyRequest): ChildAuth {
  const session = requireSession(ctx, request);
  if (session.role !== 'child') throw new ApiError(403, 'child_required', 'Only a signed-in child has this');
  return session;
}

/** Also restarts the caregiver's 15-minute idle limit. */
export function requireCaregiver(ctx: AppContext, request: FastifyRequest): CaregiverAuth {
  const session = requireSession(ctx, request);
  if (session.role !== 'caregiver') throw new ApiError(403, 'caregiver_required', 'Only a grown-up can do this');
  if (ctx.systemConfig.get('passcode_reset_required')) {
    ctx.sessions.revoke(session);
    throw new ApiError(401, 'unauthenticated', 'Please sign in');
  }
  ctx.sessions.slide(session);
  return session;
}
