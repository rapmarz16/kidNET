import {
  CAPPORT_MEDIA_TYPE,
  PORTAL_URL,
  WELCOME_URL,
  type CapportAck,
  type CapportStatus,
} from '@kidnet/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppContext } from '../context.js';

/** What each OS expects from its connectivity check once it should consider the network usable. */
const PROBE_SUCCESS: Record<string, (reply: FastifyReply) => FastifyReply> = {
  '/hotspot-detect.html': (reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send('<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>'),
  '/generate_204': (reply) => reply.code(204).send(),
  '/gen_204': (reply) => reply.code(204).send(),
  '/connecttest.txt': (reply) => reply.type('text/plain').send('Microsoft Connect Test'),
  '/ncsi.txt': (reply) => reply.type('text/plain').send('Microsoft NCSI'),
  // Firefox matches this exact literal string byte-for-byte to dismiss its captive portal
  // warning; the URL is never fetched on KidNet's air-gapped Wi-Fi.
  '/canonical.html': (reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(
        '<meta http-equiv="refresh" content="0;url=https://support.mozilla.org/kb/captive-portal"/>success',
      ),
};

export function registerCapportRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/capport', (request, reply) => {
    const captive = !ctx.acks.isAcked(ctx.identify(request));
    const body: CapportStatus = {
      captive,
      ...(captive && { 'user-portal-url': WELCOME_URL }),
      'venue-info-url': PORTAL_URL,
    };
    return reply
      .header('cache-control', 'private, no-store')
      .type(CAPPORT_MEDIA_TYPE)
      .send(JSON.stringify(body));
  });

  app.post('/api/capport/ack', (request): CapportAck => {
    ctx.acks.ack(ctx.identify(request));
    return { ok: true, redirect: PORTAL_URL };
  });

  for (const [path, sendSuccess] of Object.entries(PROBE_SUCCESS)) {
    app.get(path, (request, reply) => {
      reply.header('cache-control', 'no-store');
      return ctx.acks.isAcked(ctx.identify(request))
        ? sendSuccess(reply)
        : reply.redirect(WELCOME_URL, 302);
    });
  }
}
