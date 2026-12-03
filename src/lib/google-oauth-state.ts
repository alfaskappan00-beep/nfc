import { randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const stateCookie = z.object({ state: z.string().regex(/^[a-f0-9]{64}$/), shop_id: z.string().uuid(), actor: z.string().uuid(), issued_at: z.number().int() });
export type OAuthStateCookie = z.infer<typeof stateCookie>;

export function createOAuthState(actor: string, shopId: string): OAuthStateCookie {
  return { state: randomBytes(32).toString('hex'), shop_id: shopId, actor, issued_at: Date.now() };
}

export function validateOAuthState(raw: string | undefined, queryState: string | null, actor: string, now = Date.now()): OAuthStateCookie {
  const saved = stateCookie.parse(JSON.parse(raw || 'null'));
  const expected = Buffer.from(saved.state, 'hex');
  const supplied = Buffer.from(queryState || '', 'hex');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied) || saved.actor !== actor || now - saved.issued_at > 600_000 || now < saved.issued_at) {
    throw new Error('Invalid authorization state');
  }
  return saved;
}
