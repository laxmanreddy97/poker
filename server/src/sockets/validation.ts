import { z } from 'zod';

const nicknameSchema = z
  .string()
  .trim()
  .min(2, 'Nickname must be at least 2 characters.')
  .max(18, 'Nickname must be at most 18 characters.')
  .regex(/^[\p{L}\p{N}_\- .]+$/u, 'Nickname contains invalid characters.');

const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{4,8}$/, 'Invalid room code format.');

export const botProfileSchema = z.enum(['conservative', 'balanced', 'aggressive']);

export const roomConfigPartialSchema = z
  .object({
    smallBlind: z.number().int().min(1).max(1000).optional(),
    bigBlind: z.number().int().min(2).max(2000).optional(),
    startingStack: z.number().int().min(100).max(100000).optional(),
    maxSeats: z.number().int().min(2).max(6).optional(),
    turnTimeoutSec: z.number().int().min(10).max(120).optional(),
    autoNextHandSec: z.number().int().min(0).max(30).optional(),
  })
  .strict();

export const createRoomSchema = z.object({
  nickname: nicknameSchema,
  config: roomConfigPartialSchema.optional(),
  practiceMode: z.boolean().optional(),
  botProfiles: z.array(botProfileSchema).max(5).optional(),
});

export const joinRoomSchema = z.object({
  roomCode: roomCodeSchema,
  nickname: nicknameSchema,
  sessionToken: z.string().max(128).optional(),
});

export const roomCodeOnlySchema = z.object({
  roomCode: roomCodeSchema,
});

export const addBotSchema = z.object({
  roomCode: roomCodeSchema,
  profile: botProfileSchema,
  nickname: nicknameSchema.optional(),
});

export const removeBotSchema = z.object({
  roomCode: roomCodeSchema,
  botId: z.string().min(1).max(64),
});

export const updateConfigSchema = z.object({
  roomCode: roomCodeSchema,
  config: roomConfigPartialSchema,
});

export const playerActionSchema = z.object({
  roomCode: roomCodeSchema,
  action: z.object({
    type: z.enum(['fold', 'check', 'call', 'bet', 'raise', 'all_in']),
    amount: z.number().finite().int().min(0).max(10_000_000).optional(),
  }),
});

export const chatMessageSchema = z.object({
  roomCode: roomCodeSchema,
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message is too long.'),
});

/**
 * Strips control characters from user-supplied text.
 * Frontend also renders everything purely as React text nodes (never dangerouslySetInnerHTML).
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}
