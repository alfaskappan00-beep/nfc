import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decrypt, encrypt } from '../src/lib/google-crypto';
import { reviewAggregateSchema } from '../src/lib/google-review';
import { createOAuthState, validateOAuthState } from '../src/lib/google-oauth-state';

process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const actor='7d90717b-7cc6-43a2-a76e-12b1b49c3690';
const shop='6e61c8a7-1660-4d38-a093-b03d859984dc';

test('refresh tokens encrypt and decrypt with authenticated encryption', () => {
  const cipher=encrypt('secret-refresh-token');
  assert.notEqual(cipher,'secret-refresh-token');
  assert.equal(decrypt(cipher),'secret-refresh-token');
  const parts=cipher.split('.');
  parts[1]=Buffer.alloc(16,3).toString('base64');
  assert.throws(()=>decrypt(parts.join('.')));
});

test('OAuth state rejects replay, expiration, and another user', () => {
  const now=Date.now();
  const saved=createOAuthState(actor,shop);
  assert.equal(validateOAuthState(JSON.stringify(saved),saved.state,actor,now).shop_id,shop);
  assert.throws(()=>validateOAuthState(JSON.stringify(saved),saved.state,actor,now+600_001));
  assert.throws(()=>validateOAuthState(JSON.stringify(saved),saved.state,'2a6c660b-34f0-4e41-8a2b-2e3eb400e261',now));
  assert.throws(()=>validateOAuthState(JSON.stringify(saved),null,actor,now));
});

test('review parsing retains only aggregate fields and rejects invalid values', () => {
  const parsed=reviewAggregateSchema.parse({totalReviewCount:12,averageRating:4.6,reviews:[{comment:'private review'}]});
  assert.deepEqual(parsed,{totalReviewCount:12,averageRating:4.6});
  assert.throws(()=>reviewAggregateSchema.parse({totalReviewCount:-1,averageRating:6}));
});
