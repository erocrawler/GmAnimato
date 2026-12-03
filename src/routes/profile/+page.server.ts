import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { getAdminSettings, getSponsorClaimsByUser } from '$lib/db';
import { isTokenExpired } from '$lib/jwt';
import { env } from '$env/dynamic/private';

export const load: PageServerLoad = async ({ locals }) => {
  if (!locals.user) {
    throw redirect(303, '/login');
  }

  const settings = await getAdminSettings();
  const sponsorClaims = await getSponsorClaimsByUser(locals.user.id);
  const sponsorApiConfigured = Boolean(settings.sponsorApiUrl && settings.sponsorApiToken);
  const sponsorTokenExpired = sponsorApiConfigured ? isTokenExpired(settings.sponsorApiToken) : true;

  return {
    user: locals.user,
    sponsorApiConfigured,
    sponsorTokenExpired,
    sponsorClaims,
    sponsorUrl: env.SPONSOR_URL,
  };
};
