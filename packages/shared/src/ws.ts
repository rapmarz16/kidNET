import { z } from 'zod';
import { SESSION_STATUSES, WIND_DOWN_LEVELS, WINGS } from './constants.js';
import { apiErrorSchema } from './api.js';
import { familyBoardSchema } from './board.js';
import { remainingSecondsSchema, wingRemainingSchema } from './session.js';

export const clockSnapshotSchema = z.object({
  clockIso: z.iso.datetime(),
  realClockIso: z.iso.datetime(),
  offsetMs: z.number(),
  multiplier: z.number(),
});
export type ClockSnapshot = z.infer<typeof clockSnapshotSchema>;

/** Any `/ws/*` server may answer an unusable client message with this. */
export const wsErrorSchema = z.object({ type: z.literal('error'), ...apiErrorSchema.shape });

const id = z.string().min(1).max(128);

// --- /ws/session -----------------------------------------------------------

export const sessionClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('heartbeat'),
    wing: z.enum(WINGS).nullable(),
    itemId: id.nullable(),
    active: z.boolean(),
  }),
  z.object({ type: z.literal('activity') }),
  z.object({ type: z.literal('ping'), nonce: z.string().max(64).optional() }),
]);
export type SessionClientMessage = z.infer<typeof sessionClientMessageSchema>;

export const sessionServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    clock: clockSnapshotSchema,
    heartbeatIntervalMs: z.int().positive(),
  }),
  z.object({ type: z.literal('clock_tick'), clock: clockSnapshotSchema }),
  z.object({
    type: z.literal('ack'),
    of: z.enum(['heartbeat', 'activity']),
    clock: clockSnapshotSchema,
  }),
  z.object({ type: z.literal('pong'), nonce: z.string().optional(), clock: clockSnapshotSchema }),
  z.object({
    type: z.literal('quota_tick'),
    remainingTotal: remainingSecondsSchema,
    wingRemaining: wingRemainingSchema,
  }),
  z.object({ type: z.literal('wind_down'), level: z.enum(WIND_DOWN_LEVELS) }),
  z.object({ type: z.literal('state_change'), status: z.enum(SESSION_STATUSES) }),
  /** Sent to signed-in caregivers only. */
  z.object({ type: z.literal('parent_board_update'), board: familyBoardSchema }),
  wsErrorSchema,
]);
export type SessionServerMessage = z.infer<typeof sessionServerMessageSchema>;

// --- /ws/fridge ------------------------------------------------------------

export const FRIDGE_ITEM_KINDS = ['magnet_word', 'sticker', 'note', 'creation_pin'] as const;

const fridgePosition = {
  posX: z.number(),
  posY: z.number(),
  rotationDeg: z.number(),
  zIndex: z.int(),
};
const fridgePayload = z.record(z.string(), z.unknown());

export const fridgeItemSchema = z.object({
  id,
  authorProfileId: id.nullable(),
  kind: z.enum(FRIDGE_ITEM_KINDS),
  payload: fridgePayload,
  ...fridgePosition,
  updatedAt: z.iso.datetime(),
});
export type FridgeItem = z.infer<typeof fridgeItemSchema>;

export const fridgeClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add'),
    kind: z.enum(FRIDGE_ITEM_KINDS),
    payload: fridgePayload,
    ...fridgePosition,
  }),
  z.object({ type: z.literal('move'), id, ...fridgePosition }),
  z.object({ type: z.literal('edit'), id, payload: fridgePayload }),
  z.object({ type: z.literal('delete'), id }),
]);
export type FridgeClientMessage = z.infer<typeof fridgeClientMessageSchema>;

export const fridgeServerMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('snapshot'), items: z.array(fridgeItemSchema) }),
  z.object({ type: z.literal('upsert'), item: fridgeItemSchema }),
  z.object({ type: z.literal('delete'), id }),
  wsErrorSchema,
]);
export type FridgeServerMessage = z.infer<typeof fridgeServerMessageSchema>;

// --- /ws/arcade/:roomId ----------------------------------------------------

export const arcadeRoomIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

const arcadePlayerSchema = z.object({ id, name: z.string().min(1), ready: z.boolean() });

export const arcadeClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join') }),
  z.object({ type: z.literal('ready'), ready: z.boolean() }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('move'), move: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal('leave') }),
]);
export type ArcadeClientMessage = z.infer<typeof arcadeClientMessageSchema>;

export const arcadeServerMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join'), player: arcadePlayerSchema }),
  z.object({ type: z.literal('ready'), playerId: id, ready: z.boolean() }),
  z.object({ type: z.literal('start'), players: z.array(arcadePlayerSchema) }),
  z.object({
    type: z.literal('state'),
    players: z.array(arcadePlayerSchema),
    turnPlayerId: id.nullable(),
    /** Game-specific board state. */
    state: z.unknown(),
  }),
  /** `winnerId` is `null` for a draw. */
  z.object({ type: z.literal('finish'), winnerId: id.nullable() }),
  z.object({ type: z.literal('leave'), playerId: id }),
  wsErrorSchema,
]);
export type ArcadeServerMessage = z.infer<typeof arcadeServerMessageSchema>;
