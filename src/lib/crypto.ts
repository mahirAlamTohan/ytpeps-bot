import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

/**
 * Store-account passwords are encrypted at rest with AES-256-GCM.
 *
 * The key comes from CREDENTIALS_KEY (32+ chars) and is stretched with scrypt.
 * The ciphertext is `iv.tag.payload`, all base64 — a row that leaks without the
 * env var is useless, and the app never sends a plaintext password to the browser.
 */
const KEY_SALT = 'pilljot.credentials.v1';

function key(): Buffer {
  const secret = process.env.CREDENTIALS_KEY;
  if (!secret || secret.length < 16) {
    // Dev fallback so the app runs out of the box; production must set it.
    if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE === 'false') {
      throw new Error('CREDENTIALS_KEY is required when DEMO_MODE is false');
    }
    return scryptSync('pilljot-dev-key-not-secret', KEY_SALT, 32);
  }
  return scryptSync(secret, KEY_SALT, 32);
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const payload = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), payload.toString('base64')].join('.');
}

export function decryptSecret(sealed: string): string {
  const [ivB64, tagB64, payloadB64] = sealed.split('.');
  if (!ivB64 || !tagB64 || !payloadB64) throw new Error('malformed secret');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(payloadB64, 'base64')), decipher.final()]).toString('utf8');
}

/** `spiderbuys@proton.me` -> `spi•••@proton.me` for list views. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '•••';
  const head = user.slice(0, Math.min(3, Math.max(1, user.length - 2)));
  return `${head}•••@${domain}`;
}
