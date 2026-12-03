import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';

/**
 * Resolve the HMAC signing key for webhook callback URLs.
 * Prefers explicit WEBHOOK_SECRET; falls back to WORKER_TASK_SECRET, JWT_SECRET,
 * or a hash of JWT_PRIVATE_KEY so existing deployments gain signed callbacks
 * automatically. Returns null when no server secret is configured (local dev/tests).
 */
export function getWebhookSigningSecret(e: Record<string, string | undefined> = env): string | null {
  const direct = e.WEBHOOK_SECRET?.trim() || e.WORKER_TASK_SECRET?.trim() || e.JWT_SECRET?.trim();
  if (direct) return direct;
  const priv = e.JWT_PRIVATE_KEY?.trim();
  if (priv) {
    return crypto.createHash('sha256').update(`webhook:${priv}`).digest('hex');
  }
  return null;
}

function computeWebhookHmac(secret: string, videoId: string, timestampSec: string): string {
  return crypto.createHmac('sha256', secret).update(`${videoId}:${timestampSec}`).digest('hex');
}

/**
 * Append `t` and `sig` query parameters to a webhook callback URL when a signing secret is active.
 */
export function signCallbackUrl(
  callbackUrl: string,
  videoId: string,
  nowMs: number = Date.now(),
  e: Record<string, string | undefined> = env
): string {
  const secret = getWebhookSigningSecret(e);
  if (!secret) return callbackUrl;
  const url = new URL(callbackUrl);
  const t = String(Math.floor(nowMs / 1000));
  url.searchParams.set('t', t);
  url.searchParams.set('sig', computeWebhookHmac(secret, videoId, t));
  return url.toString();
}

export type WebhookVerifyResult = { ok: true } | { ok: false; reason: string };

const MAX_FUTURE_SKEW_SECONDS = 300;
const DEFAULT_MAX_AGE_SECONDS = 86_400; // 24 hours

/**
 * Verify the HMAC signature on an incoming webhook request URL.
 * When no signing secret is configured, returns `{ ok: true }` (inactive mode).
 */
export function verifyWebhookSignature(
  requestUrl: string | URL,
  videoId: string,
  nowMs: number = Date.now(),
  maxAgeSeconds: number = DEFAULT_MAX_AGE_SECONDS,
  e: Record<string, string | undefined> = env
): WebhookVerifyResult {
  const secret = getWebhookSigningSecret(e);
  if (!secret) return { ok: true };

  let url: URL;
  try {
    url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }

  const t = url.searchParams.get('t') ?? '';
  const sig = url.searchParams.get('sig') ?? '';
  if (!/^\d+$/.test(t) || !/^[0-9a-f]{64}$/i.test(sig)) {
    return { ok: false, reason: 'missing_or_malformed_signature' };
  }

  const tsSec = Number(t);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(tsSec)) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  if (nowSec - tsSec > maxAgeSeconds) {
    return { ok: false, reason: 'expired_signature' };
  }
  if (tsSec - nowSec > MAX_FUTURE_SKEW_SECONDS) {
    return { ok: false, reason: 'future_timestamp' };
  }

  const expected = computeWebhookHmac(secret, videoId, t);
  const actualBuf = Buffer.from(sig.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { ok: false, reason: 'signature_mismatch' };
  }

  return { ok: true };
}
