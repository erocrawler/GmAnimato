import type { Handle } from '@sveltejs/kit';
import { redirect } from '@sveltejs/kit';
import { getSessionByToken, getUserById, deleteSession, deleteExpiredSessions, getAllSponsorClaims, deleteSponsorClaim, expireSponsorClaim, updateSponsorClaim, updateUser, getAdminSettings, getApiTokenByHash, touchApiToken } from '$lib/db';
import { isAdminGatedPath, canonicalizeGatePath } from '$lib/adminGate';
import { isSessionExpired, verifyJWT, JWT_ENABLED, generateJWT, SESSION_COOKIE_OPTIONS } from '$lib/session';
import { building, dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { gatePatRequest, jsonError, wantsJsonUnauthorized } from '$lib/patAuth';
import { patRateLimiter } from '$lib/rateLimit';
import { isCrossSiteFormSubmission } from '$lib/csrf';

function applySecurityHeaders(response: Response, url: URL): Response {
  const apply = (headers: Headers) => {
    if (!headers.has('X-Content-Type-Options')) headers.set('X-Content-Type-Options', 'nosniff');
    if (!headers.has('X-Frame-Options')) headers.set('X-Frame-Options', 'SAMEORIGIN');
    if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (!headers.has('Permissions-Policy')) headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (!dev && url.protocol === 'https:' && !headers.has('Strict-Transport-Security')) {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
  };
  try {
    apply(response.headers);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    apply(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

/**
 * Schedule cleanup task to run at a specific time each day (3 AM server local time)
 */
function scheduleCleanupTask() {
  const now = new Date();
  const nextRun = new Date();
  
  // Set to 3 AM local time
  nextRun.setHours(3, 0, 0, 0);
  
  // If it's already past 3 AM today, schedule for tomorrow
  if (nextRun <= now) {
    nextRun.setDate(nextRun.getDate() + 1);
  }
  
  const delay = nextRun.getTime() - now.getTime();
  
  console.log(`[Background Tasks] Cleanup scheduled for ${nextRun.toString()}`);
  
  // Schedule for the first time
  setTimeout(async () => {
    await runCleanup();
    // Then repeat every 24 hours
    setInterval(runCleanup, 1000 * 60 * 60 * 24);
  }, delay);
}

async function revalidateSponsors(claims: Awaited<ReturnType<typeof getAllSponsorClaims>>) {
  try {
    console.log('[Background Tasks] Revalidating sponsor claims...');
    
    if (claims.length === 0) {
      console.log('[Background Tasks] No sponsor claims to validate');
      return;
    }

    // Fetch current sponsors from API
    const settings = await getAdminSettings();
    const sponsorApiUrl = settings.sponsorApiUrl || env.SPONSOR_API_URL || 'http://localhost:3999';
    const sponsorToken = settings.sponsorApiToken || env.SPONSOR_API_TOKEN;
    
    if (!sponsorToken) {
      console.error('[Background Tasks] Sponsor API token not configured in settings or environment, skipping sponsor validation');
      return;
    }

    const response = await fetch(`${sponsorApiUrl}/sponsors`, {
      headers: {
        'Authorization': `${sponsorToken}`
      }
    });

    if (!response.ok) {
      console.error(`[Background Tasks] Failed to fetch sponsors: ${response.status}`);
      return;
    }

    const data = await response.json();
    console.log('[Background Tasks] Sponsor API raw response:', JSON.stringify(data, null, 2));
    const currentSponsors = data.sponsors || [];
    
    // Safety check: if API returns empty sponsors, don't clear everyone (may be API bug)
    if (currentSponsors.length === 0) {
      console.error('[Background Tasks] Sponsor API returned empty list - skipping validation to prevent false expirations');
      return;
    }
    
    // Create a map of current sponsors by username
    const sponsorMap = new Map<string, { tier: string; status: string }>(
      currentSponsors.map((s: any) => [
        s.fansDomainName?.toLowerCase(),
        { tier: s.schemeName, status: s.status }
      ])
    );
    
    // Get role configuration
    const roles = (settings.roles || []) as Array<{ name: string; sponsorTier?: string }>;
    const tierToRoleMap = new Map<string, string>();
    roles.forEach(role => {
      if (role.sponsorTier) {
        tierToRoleMap.set(role.sponsorTier, role.name);
      }
    });
    
    let expiredCount = 0;
    let updatedCount = 0;
    let renewedCount = 0;
    let syncedCount = 0;

    // Check each claim against current sponsors
    for (const claim of claims) {
      // Manual claims (admin-granted roles) are NOT sponsor-API-backed — skip
      // revalidation here; their expiry is enforced by purgeExpiredManualClaims.
      if (claim.claim_type === 'manual') continue;

      const sponsorInfo = sponsorMap.get(claim.sponsor_username.toLowerCase());
      
      if (!sponsorInfo) {
        // Sponsor no longer exists - mark as expired and remove role (if not already expired)
        if (!claim.expired_at) {
          console.log(`[Background Tasks] Sponsor no longer exists: ${claim.sponsor_username} (user: ${claim.user_id})`);
          
          const user = await getUserById(claim.user_id);
          if (user) {
            const updatedRoles = user.roles.filter(r => r !== claim.applied_role);
            await updateUser(claim.user_id, { roles: updatedRoles });
            console.log(`[Background Tasks] Removed role '${claim.applied_role}' from user ${user.username}`);
          }
          
          await expireSponsorClaim(claim.id);
          expiredCount++;
        }
      } else {
        // Sponsor exists - check if it was expired and needs renewal
        if (claim.expired_at) {
          console.log(`[Background Tasks] Sponsor renewed: ${claim.sponsor_username} (user: ${claim.user_id})`);
          
          // Check if tier matches
          const expectedRole = tierToRoleMap.get(sponsorInfo.tier);
          if (expectedRole) {
            const user = await getUserById(claim.user_id);
            if (user) {
              // Restore the role if not present
              if (!user.roles.includes(expectedRole)) {
                const updatedRoles = [...user.roles, expectedRole];
                await updateUser(claim.user_id, { roles: updatedRoles });
                console.log(`[Background Tasks] Restored role '${expectedRole}' to user ${user.username}`);
              }
            }
            
            // Un-expire the claim and align tier/role
            await updateSponsorClaim(claim.id, { expired_at: null });
            if (sponsorInfo.tier !== claim.sponsor_tier && expectedRole) {
              await updateSponsorClaim(claim.id, { sponsor_tier: sponsorInfo.tier, applied_role: expectedRole });
              updatedCount++;
            }
            renewedCount++;
          }
        } else if (sponsorInfo.tier !== claim.sponsor_tier) {
          // Tier changed - update role
          const newRole = tierToRoleMap.get(sponsorInfo.tier);
          
          if (!newRole) {
            // New tier has no role mapping - mark as expired
            console.log(`[Background Tasks] Sponsor tier changed to unmapped tier: ${claim.sponsor_username} (${claim.sponsor_tier} → ${sponsorInfo.tier})`);
            
            const user = await getUserById(claim.user_id);
            if (user) {
              const updatedRoles = user.roles.filter(r => r !== claim.applied_role);
              await updateUser(claim.user_id, { roles: updatedRoles });
              console.log(`[Background Tasks] Removed role '${claim.applied_role}' from user ${user.username}`);
            }
            
            await expireSponsorClaim(claim.id);
            expiredCount++;
          } else {
            // Update to new role
            console.log(`[Background Tasks] Sponsor tier changed: ${claim.sponsor_username} (${claim.sponsor_tier} → ${sponsorInfo.tier})`);
            
            const user = await getUserById(claim.user_id);
            if (user) {
              // Remove old role and add new role
              let updatedRoles = user.roles.filter(r => r !== claim.applied_role);
              if (!updatedRoles.includes(newRole)) {
                updatedRoles.push(newRole);
              }
              await updateUser(claim.user_id, { roles: updatedRoles });
              console.log(`[Background Tasks] Updated user ${user.username}: role '${claim.applied_role}' → '${newRole}'`);
            }
            
            // Update the claim record with new tier and role
            const updated = await updateSponsorClaim(claim.id, { sponsor_tier: sponsorInfo.tier, applied_role: newRole });
            if (updated) {
              updatedCount++;
            }
          }
        } else {
          // Tier matches - ensure user has the correct role (synchronization check)
          // Use the applied_role from the claim record to ensure consistency
          const user = await getUserById(claim.user_id);
          if (user && claim.applied_role && !user.roles.includes(claim.applied_role)) {
            // User is missing the expected role - restore it
            const updatedRoles = [...user.roles, claim.applied_role];
            await updateUser(claim.user_id, { roles: updatedRoles });
            console.log(`[Background Tasks] Synchronized role '${claim.applied_role}' to user ${user.username} (sponsor claim was active but role was missing)`);
            syncedCount++;
          }
        }
      }
    }
    
    console.log(`[Background Tasks] Sponsor validation complete: ${expiredCount} expired, ${updatedCount} tier changes, ${renewedCount} renewed, ${syncedCount} synchronized`);
  } catch (err) {
    console.error('[Background Tasks] Sponsor revalidation error:', err);
  }
}

/**
 * Expire admin-granted (manual) role claims whose expired_at has passed.
 * Mirrors the sponsor sweep: removes the applied role from the user, keeping
 * the claim record marked as expired (admin can extend/clear it later).
 */
async function purgeExpiredManualClaims(claims: Awaited<ReturnType<typeof getAllSponsorClaims>>) {
  try {
    let expiredCount = 0;

    for (const claim of claims) {
      if (claim.claim_type !== 'manual') continue;
      if (!claim.expired_at) continue; // no expiry = permanent grant
      if (new Date(claim.expired_at) > new Date()) continue; // not expired yet

      // Remove the role if the user still has it
      const user = await getUserById(claim.user_id);
      if (user && user.roles.includes(claim.applied_role)) {
        const updatedRoles = user.roles.filter((r) => r !== claim.applied_role);
        await updateUser(claim.user_id, { roles: updatedRoles });
        console.log(`[Background Tasks] Manual role expired: removed '${claim.applied_role}' from user ${user.username}`);
        expiredCount++;
      }
    }

    if (expiredCount > 0) {
      console.log(`[Background Tasks] Manual role expiry complete: ${expiredCount} role(s) removed`);
    }
  } catch (err) {
    console.error('[Background Tasks] Manual role expiry error:', err);
  }
}

async function runCleanup() {
  try {
    console.log('[Background Tasks] Running cleanup tasks...');
    
    // Clean up expired sessions
    console.log('[Background Tasks] Running session cleanup...');
    const deleted = await deleteExpiredSessions();
    console.log(`[Background Tasks] Deleted ${deleted} expired sessions`);

    // Load claims once and pass the relevant slices to each pass
    const allClaims = await getAllSponsorClaims();
    const manualClaims = allClaims.filter((c) => c.claim_type === 'manual');
    const sponsorClaims = allClaims.filter((c) => c.claim_type !== 'manual');

    // Expire admin-granted roles past their expiry
    await purgeExpiredManualClaims(manualClaims);
    
    // Revalidate sponsor claims
    await revalidateSponsors(sponsorClaims);
  } catch (err) {
    console.error('[Background Tasks] Cleanup error:', err);
  }
}

// Initialize background tasks on server start (not during build)
if (!building) {
  console.log('[Background Tasks] Server started: Initializing...');
  // Run cleanup tasks immediately on startup
  runCleanup().catch(err => console.error('[Background Tasks] Initial cleanup error:', err));
  // Then schedule for regular intervals
  scheduleCleanupTask();
  // Hourly queue sweep (time out stuck jobs, move long local waits to RunPod).
  // Dynamic import keeps the sweeper's dependencies out of the build/test import graph.
  import('$lib/queueSweeperRuntime')
    .then((m) => m.startQueueSweeper())
    .catch((err) => console.error('[Queue Sweep] Failed to start:', err));
}

/**
 * Secure authentication middleware (Hybrid: JWT + Refresh Token Sessions)
 * 
 * Priority:
 * 0. Personal access token (`Authorization: Bearer anim_pat_…`): authenticated
 *    on its own, restricted to the video-flow allowlist, rate limited, and never
 *    mixed with cookies (see src/lib/patAuth.ts)
 * 1. Try JWT from cookie (short-lived access token)
 * 2. Try JWT from Authorization header (API access token)
 * 3. Fall back to session token from DB (long-lived refresh token for token refresh)
 * 
 * JWT: 30-minute access tokens, validated instantly without DB lookup
 * Session: 7-day refresh tokens stored in DB, allow token refresh and revocation
 */
export const handle: Handle = async ({ event, resolve }) => {
  const jwtCookie = event.cookies.get('session');
  const refreshCookie = event.cookies.get('refresh_token');
  const authHeader = event.request.headers.get('authorization');

  // Priority 0: personal access token. A PAT request is decided entirely here
  // (401 invalid/expired/revoked → 403 outside the allowlist → 429 rate limit)
  // and ignores any cookies. Anything not carrying an anim_pat_ Bearer falls
  // through to the unchanged cookie / JWT flow below.
  try {
    const gate = await gatePatRequest(
      {
        authorization: authHeader,
        method: event.request.method,
        pathname: event.url.pathname,
        isDataRequest: event.isDataRequest,
      },
      { getApiTokenByHash, getUserById, touchApiToken },
      patRateLimiter
    );
    if (gate.kind === 'reject') return gate.response;
    if (gate.kind === 'ok') {
      // Token requests are exempt from the form-origin check: they carry no
      // ambient credentials (see src/lib/csrf.ts for the reasoning).
      // Strip 'admin' from PAT requests so compromised tokens cannot exercise
      // cross-user admin overrides on allowlisted video routes.
      event.locals.user = {
        id: gate.user.id,
        username: gate.user.username,
        email: gate.user.email,
        roles: (gate.user.roles ?? []).filter((r) => r.toLowerCase() !== 'admin'),
        created_at: gate.user.created_at,
        updated_at: gate.user.updated_at,
      };
      event.locals.token = {
        id: gate.token.id,
        name: gate.token.name,
        prefix: gate.token.prefix,
        expires_at: gate.token.expires_at,
      };
      return applySecurityHeaders(await resolve(event), event.url);
    }
  } catch (err) {
    console.error('[PAT] validation error:', err);
    return jsonError(500, 'Token validation failed', 'server_error');
  }

  // Replacement for SvelteKit's built-in csrf.checkOrigin (disabled in
  // svelte.config.js so that token requests above can skip it).
  if (isCrossSiteFormSubmission(event.request, event.url.origin, { dev })) {
    const message = `Cross-site ${event.request.method} form submissions are forbidden`;
    if (event.request.headers.get('accept') === 'application/json') {
      return new Response(JSON.stringify({ message }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(message, { status: 403, headers: { 'Content-Type': 'text/plain' } });
  }

  // Priority 1: Try JWT from cookie (primary)
  if (jwtCookie) {
    try {
      const jwtPayload = verifyJWT(jwtCookie);
      if (jwtPayload) {
        // Valid JWT in cookie - must verify user still exists in DB
        const user = await getUserById(jwtPayload.id);
        if (user) {
          // User exists and is valid, use DB data (for current roles/permissions)
          event.locals.user = {
            id: user.id,
            username: user.username,
            email: user.email,
            roles: user.roles,
            created_at: user.created_at,
            updated_at: user.updated_at,
          };
        } else {
          // User not found - account was deleted/deactivated after login
          // Delete the invalid cookies and reject
          event.cookies.delete('session', { path: '/' });
          event.cookies.delete('refresh_token', { path: '/' });
          console.warn(`JWT cookie invalid: User ${jwtPayload.id} not found in database`);
        }
      } else if (refreshCookie && JWT_ENABLED) {
        // JWT expired/invalid but we have refresh token - auto-refresh
        const session = await getSessionByToken(refreshCookie);
        if (session && !isSessionExpired(new Date(session.expires_at))) {
          const user = await getUserById(session.user_id);
          if (user) {
            event.locals.user = {
              id: user.id,
              username: user.username,
              email: user.email,
              roles: user.roles,
              created_at: user.created_at,
              updated_at: user.updated_at,
            };

            // Auto-refresh: generate new JWT and update cookie seamlessly
            const newJwt = generateJWT({
              id: user.id,
              username: user.username,
              email: user.email,
              roles: user.roles,
            });
            if (newJwt) {
              event.cookies.set('session', newJwt, SESSION_COOKIE_OPTIONS);
            }
          }
        } else if (session) {
          // Session expired, delete it
          await deleteSession(refreshCookie);
          event.cookies.delete('session', { path: '/' });
          event.cookies.delete('refresh_token', { path: '/' });
        }
      } else if (!JWT_ENABLED) {
        // Fallback: JWT disabled, treat session cookie as session token
        const session = await getSessionByToken(jwtCookie);
        if (session && !isSessionExpired(new Date(session.expires_at))) {
          const user = await getUserById(session.user_id);
          if (user) {
            event.locals.user = {
              id: user.id,
              username: user.username,
              email: user.email,
              roles: user.roles,
              created_at: user.created_at,
              updated_at: user.updated_at,
            };
          }
        } else if (session) {
          await deleteSession(jwtCookie);
          event.cookies.delete('session', { path: '/' });
        }
      }
    } catch (err) {
      console.error('Cookie validation error:', err);
    }
  }

  // Priority 2: If no cookie, try JWT from Authorization header (API)
  if (!event.locals.user && authHeader) {
    try {
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      if (tokenMatch) {
        const token = tokenMatch[1];
        const payload = verifyJWT(token);
        
        if (payload) {
          // Valid JWT - must verify user still exists in DB
          const user = await getUserById(payload.id);
          if (user) {
            // User exists, use DB data for current roles/permissions
            event.locals.user = {
              id: user.id,
              username: user.username,
              email: user.email,
              roles: user.roles,
              created_at: user.created_at,
              updated_at: user.updated_at,
            };
          } else {
            // User not found - reject even though JWT is valid
            console.warn(`JWT header invalid: User ${payload.id} not found in database`);
          }
        }
      }
    } catch (err) {
      console.error('JWT validation error:', err);
    }
  }

  // Define public routes (no auth required)
  const publicRoutes = [
    '/',
    '/login',
    '/api/auth',
    '/api/auth/session',
    '/api/logout',
    '/api/i2v-webhook',
    '/api/worker/task',
    '/auth/gmgard',
    '/auth/gmgard/callback'
  ];
  const pathname = new URL(event.request.url).pathname;

  // Check if route is public
  const isPublic = publicRoutes.some((route) => pathname === route || pathname.startsWith(route + '/'));
  // Redirect to login if trying to access protected route without auth
  if (!isPublic && !event.locals.user) {
    // Programmatic API clients get a 401 JSON; browsers keep the login redirect.
    if (wantsJsonUnauthorized(pathname, event.request.headers)) {
      return jsonError(401, 'Authentication required', 'unauthenticated');
    }
    throw redirect(303, '/login');
  }

  // Check admin access for admin routes
  // (gate uses the canonical path; the public-route check above intentionally keeps the raw one)
  if (isAdminGatedPath(pathname)) {
    if (!event.locals.user?.roles?.includes('admin')) {
      const canonical = canonicalizeGatePath(pathname) ?? pathname;
      if (wantsJsonUnauthorized(canonical, event.request.headers)) {
        return applySecurityHeaders(jsonError(403, 'Forbidden', 'forbidden'), event.url);
      }
      throw redirect(303, '/');
    }
  }

  return applySecurityHeaders(await resolve(event), event.url);
};

