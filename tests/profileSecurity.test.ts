import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  settings: {} as any,
  claims: [] as any[],
  expired: false,
}));

vi.mock('$lib/db', () => ({
  getAdminSettings: async () => h.settings,
  getSponsorClaimsByUser: async () => h.claims,
}));
vi.mock('$lib/jwt', () => ({
  isTokenExpired: () => h.expired,
}));
vi.mock('$env/dynamic/private', () => ({
  env: { SPONSOR_URL: 'https://sponsor.example' },
}));

import { load } from '../src/routes/profile/+page.server';

describe('/profile server load security', () => {
  beforeEach(() => {
    h.settings = {
      sponsorApiUrl: 'https://internal-crawler.local:3999',
      sponsorApiToken: 'secret-bearer-token-xyz',
    };
    h.claims = [];
    h.expired = false;
  });

  it('strips sponsorApiUrl and sponsorApiToken and exposes boolean status flags instead', async () => {
    const result = (await load({
      locals: { user: { id: 'u1', username: 'alice', email: 'a@test', roles: ['free'] } },
    } as any)) as Record<string, any>;

    expect(result).not.toHaveProperty('sponsorApiToken');
    expect(result).not.toHaveProperty('sponsorApiUrl');
    expect(result.sponsorApiConfigured).toBe(true);
    expect(result.sponsorTokenExpired).toBe(false);
    expect(result.sponsorUrl).toBe('https://sponsor.example');
    expect(JSON.stringify(result)).not.toContain('secret-bearer-token-xyz');
    expect(JSON.stringify(result)).not.toContain('internal-crawler.local');
  });

  it('reports sponsorTokenExpired true when unconfigured or expired', async () => {
    h.expired = true;
    const expiredRes = (await load({
      locals: { user: { id: 'u1', username: 'alice', roles: ['free'] } },
    } as any)) as Record<string, any>;
    expect(expiredRes.sponsorApiConfigured).toBe(true);
    expect(expiredRes.sponsorTokenExpired).toBe(true);

    h.settings = {};
    h.expired = false;
    const unconfRes = (await load({
      locals: { user: { id: 'u1', username: 'alice', roles: ['free'] } },
    } as any)) as Record<string, any>;
    expect(unconfRes.sponsorApiConfigured).toBe(false);
    expect(unconfRes.sponsorTokenExpired).toBe(true);
  });
});
