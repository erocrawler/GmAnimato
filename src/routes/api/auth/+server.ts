import crypto from 'node:crypto';
import type { RequestHandler } from '@sveltejs/kit';
import { authenticateUser, registerUser } from '$lib/auth';
import { validateUser, formatValidationErrors } from '$lib/validation';
import { getAdminSettings, createSession } from '$lib/db';
import { authRateLimiter, authIpRateLimiter, loginLockout } from '$lib/rateLimit';

function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
import {
  generateJWT,
  generateSessionToken,
  getSessionExpiry,
  SESSION_COOKIE_OPTIONS,
  JWT_ENABLED,
} from '$lib/session';

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_BYTES = 72;

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  let ip = 'unknown';
  try { ip = getClientAddress(); } catch { /* no address available */ }
  let body: any;
  try {
    body = await request.json();
  } catch {
    return new Response(
      JSON.stringify({ error: 'Invalid JSON body', errorCode: 'invalid_json' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }
  const action = body?.action as string | undefined; // 'login' or 'register'
  const username = body?.username as string | undefined;
  const password = body?.password as string | undefined;
  const email = body?.email as string | undefined;

  if (!action || !username || !password) {
    return new Response(
      JSON.stringify({ error: 'Missing required fields (action, username, password)', errorCode: 'missing_fields' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // Validate field lengths
  const validationErrors = validateUser({ username, email });
  if (validationErrors.length > 0) {
    return new Response(
      JSON.stringify({ error: formatValidationErrors(validationErrors), errorCode: 'validation_error' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const userKey = `${ip}|${username.toLowerCase()}`;
  const ipLimit = authIpRateLimiter.consume(ip);
  const limit = authRateLimiter.consume(userKey);
  if (!ipLimit.allowed || !limit.allowed) {
    const retryAfter = !ipLimit.allowed
      ? ipLimit.retryAfterSeconds
      : !limit.allowed
        ? limit.retryAfterSeconds
        : 1;
    return new Response(
      JSON.stringify({ error: 'Too many attempts, try again later', errorCode: 'rate_limited' }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) } }
    );
  }

  if (action === 'login') {
    const lockedSec = loginLockout.lockedFor(userKey);
    if (lockedSec > 0) {
      return new Response(
        JSON.stringify({ error: 'Too many failed login attempts, try again later', errorCode: 'account_locked' }),
        { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(lockedSec) } }
      );
    }
    const user = await authenticateUser(username, password);
    if (!user) {
      loginLockout.recordFailure(userKey);
      return new Response(JSON.stringify({ error: 'Invalid credentials', errorCode: 'invalid_credentials' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    loginLockout.recordSuccess(userKey);

    if (JWT_ENABLED) {
      // Generate short-lived JWT (30 min) for API access
      const jwt = generateJWT({
        id: user.id,
        username: user.username,
        email: user.email,
        roles: user.roles,
      });

      if (!jwt) {
        return new Response(JSON.stringify({ error: 'JWT not available' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Generate long-lived refresh token (7 days) for token refresh
      const refreshToken = generateSessionToken();
      const expiresAt = getSessionExpiry();
      await createSession(user.id, refreshToken, expiresAt);

      // Set JWT as httpOnly cookie (short-lived)
      cookies.set('session', jwt, SESSION_COOKIE_OPTIONS);
      
      // Set refresh token in separate cookie for seamless auto-refresh
      cookies.set('refresh_token', refreshToken, {
        ...SESSION_COOKIE_OPTIONS,
        expires: expiresAt,
      });

      return new Response(JSON.stringify({ success: true, user, jwt, refreshToken }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Fallback: use legacy DB-backed session when JWT keys are not configured
    const sessionToken = generateSessionToken();
    const expiresAt = getSessionExpiry();
    await createSession(user.id, sessionToken, expiresAt);

    cookies.set('session', sessionToken, {
      ...SESSION_COOKIE_OPTIONS,
      expires: expiresAt,
    });

    return new Response(JSON.stringify({ success: true, user, session: sessionToken }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (action === 'register') {
    // Check if registration is enabled
    const settings = await getAdminSettings();
    if (!settings.registrationEnabled) {
      return new Response(JSON.stringify({ error: 'Registration is currently disabled', errorCode: 'registration_disabled' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Validate passcode if configured
    if (settings.registrationPasscode) {
      const passcode = body.passcode as string | undefined;
      if (!passcode || !constantTimeEqualString(passcode, settings.registrationPasscode)) {
        return new Response(JSON.stringify({ error: 'Invalid registration passcode', errorCode: 'invalid_passcode' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    // Same minimum as api/profile/change-password (login is intentionally not restricted: legacy accounts)
    if (password.length < MIN_PASSWORD_LENGTH) {
      return new Response(
        JSON.stringify({ error: 'Password must be at least 6 characters', errorCode: 'password_too_short' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      return new Response(
        JSON.stringify({ error: 'Password must be at most 72 bytes', errorCode: 'password_too_long' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const user = await registerUser(username, password, email);
    if (!user) {
      return new Response(JSON.stringify({ error: 'Username already exists', errorCode: 'username_taken' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (JWT_ENABLED) {
      // Generate short-lived JWT (30 min) for API access
      const jwt = generateJWT({
        id: user.id,
        username: user.username,
        email: user.email,
        roles: user.roles,
      });

      if (!jwt) {
        return new Response(JSON.stringify({ error: 'JWT not available' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Generate long-lived refresh token (7 days) for token refresh
      const refreshToken = generateSessionToken();
      const expiresAt = getSessionExpiry();
      await createSession(user.id, refreshToken, expiresAt);

      // Set JWT as httpOnly cookie (short-lived)
      cookies.set('session', jwt, SESSION_COOKIE_OPTIONS);
      
      // Set refresh token in separate cookie for seamless auto-refresh
      cookies.set('refresh_token', refreshToken, {
        ...SESSION_COOKIE_OPTIONS,
        expires: expiresAt,
      });

      return new Response(JSON.stringify({ success: true, user, jwt, refreshToken }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Fallback: use legacy DB-backed session when JWT keys are not configured
    const sessionToken = generateSessionToken();
    const expiresAt = getSessionExpiry();
    await createSession(user.id, sessionToken, expiresAt);

    cookies.set('session', sessionToken, {
      ...SESSION_COOKIE_OPTIONS,
      expires: expiresAt,
    });

    return new Response(JSON.stringify({ success: true, user, session: sessionToken }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ error: 'Unknown action' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
};
