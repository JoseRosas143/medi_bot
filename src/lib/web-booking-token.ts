import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';

type WebBooking = { id: string; start: string; treatmentId: number | null; expiresAt: number };
const purpose = Buffer.from('benson-web-booking-v1');

function key() {
  const secret = process.env.CLINIC_WEB_BOOKING_SECRET;
  return secret && Buffer.byteLength(secret) >= 32 ? createHash('sha256').update(secret).digest() : null;
}

export const webBookingEnabled = () => Boolean(key());

export function createWebBookingToken(start: string, treatmentId: number | null) {
  const secret = key();
  if (!secret) throw new Error('Web booking is not enabled');
  const intent: WebBooking = { id: randomUUID(), start, treatmentId, expiresAt: Date.now() + 15 * 60_000 };
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, nonce);
  cipher.setAAD(purpose);
  const sealed = Buffer.concat([cipher.update(JSON.stringify(intent)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), sealed]).toString('base64url');
}

export function readWebBookingToken(token: string, now = Date.now()): WebBooking | null {
  const secret = key();
  if (!secret || !/^[A-Za-z0-9_-]{60,450}$/.test(token)) return null;
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.toString('base64url') !== token) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12));
    decipher.setAAD(purpose);
    decipher.setAuthTag(bytes.subarray(12, 28));
    const value = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString()) as WebBooking;
    if (!Number.isFinite(value.expiresAt) || value.expiresAt <= now || !(Date.parse(value.start) > now)) return null;
    return value;
  } catch {
    return null;
  }
}
