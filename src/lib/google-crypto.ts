import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function key() {
  const value = Buffer.from(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY || '', 'base64');
  if (value.length !== 32) throw new Error('Configure a base64 encoded 32-byte GOOGLE_TOKEN_ENCRYPTION_KEY');
  return value;
}

export function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(part => part.toString('base64')).join('.');
}

export function decrypt(value: string) {
  const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64'));
  if (!iv || !tag || !body || iv.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted token');
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}
