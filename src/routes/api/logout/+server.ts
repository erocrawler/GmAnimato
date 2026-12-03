import type { RequestHandler } from '@sveltejs/kit';
import { redirect } from '@sveltejs/kit';
import { deleteSession } from '$lib/db';
import { JWT_ENABLED } from '$lib/session';

export const POST: RequestHandler = async ({ cookies }) => {
  // Delete DB sessions for both refresh_token and (when JWT is disabled) session cookie
  const refreshToken = cookies.get('refresh_token');
  if (refreshToken) {
    await deleteSession(refreshToken).catch(() => {});
  }
  const sessionToken = cookies.get('session');
  if (sessionToken && (!JWT_ENABLED || sessionToken.split('.').length !== 3)) {
    await deleteSession(sessionToken).catch(() => {});
  }
  
  // Delete both cookies
  cookies.delete('session', { path: '/' });
  cookies.delete('refresh_token', { path: '/' });
  throw redirect(303, '/login');
};
