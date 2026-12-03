import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signCallbackUrl, verifyWebhookSignature, getWebhookSigningSecret } from '../src/lib/webhookAuth';

const h = vi.hoisted(() => ({
  video: null as any,
  updates: [] as any[],
  env: {} as Record<string, string | undefined>,
}));

vi.mock('$lib/db', () => ({
  getVideoById: async (id: string) => (h.video && h.video.id === id ? { ...h.video } : undefined),
  completeVideoIfNotFinal: async (id: string, jobId: string, patch: any) => {
    if (!h.video || h.video.id !== id || h.video.job_id !== jobId) return false;
    h.updates.push(patch);
    h.video = { ...h.video, ...patch };
    return true;
  },
  updateVideo: async () => null,
  getUserById: async () => undefined,
  getAdminSettings: async () => ({}),
  getLocalJobStats: async () => ({ queued: 0, processing: 0 }),
  getWorkflowById: async () => undefined,
  getDefaultWorkflow: async () => undefined,
  claimJobForMigration: async () => null,
}));
vi.mock('$lib/validation', () => ({ validateVideoEntry: () => [], formatValidationErrors: () => '' }));
vi.mock('$lib/s3', () => ({ uploadBufferToS3: async () => '/media/b/out.mp4' }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$lib/ref2vPoster', () => ({ extractRef2VPosterFromResult: async () => null }));
vi.mock('$lib/userLock', () => ({
  withUserLock: async (_id: string, fn: () => Promise<Response>) => fn(),
  UserLockTimeoutError: class extends Error {},
  userLockBusyResponse: () => new Response('busy', { status: 429 }),
}));

import { POST as webhookPost } from '../src/routes/api/i2v-webhook/[id]/+server';
import { POST as kickoffPost } from '../src/routes/api/i2v/kickoff/+server';

describe('webhook HMAC signing & verification', () => {
  it('stays inactive when no secret env is configured', () => {
    expect(getWebhookSigningSecret({})).toBeNull();
    const raw = 'https://app.test/api/i2v-webhook/v1';
    expect(signCallbackUrl(raw, 'v1', 1_700_000_000_000, {})).toBe(raw);
    expect(verifyWebhookSignature(raw, 'v1', 1_700_000_000_000, 86400, {})).toEqual({ ok: true });
  });

  it('signs and verifies callback URLs and rejects tampered, wrong-video, expired, and future URLs', () => {
    const env = { WEBHOOK_SECRET: 'super-secret-key' };
    const now = 1_700_000_000_000;
    const signed = signCallbackUrl('https://app.test/api/i2v-webhook/v1', 'v1', now, env);
    expect(verifyWebhookSignature(signed, 'v1', now + 60_000, 86400, env)).toEqual({ ok: true });

    // Tampered signature
    const u = new URL(signed);
    const sig = u.searchParams.get('sig')!;
    u.searchParams.set('sig', (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1));
    expect(verifyWebhookSignature(u, 'v1', now + 60_000, 86400, env)).toEqual({
      ok: false,
      reason: 'signature_mismatch',
    });

    // Cross-video replay
    expect(verifyWebhookSignature(signed, 'v2', now + 60_000, 86400, env)).toEqual({
      ok: false,
      reason: 'signature_mismatch',
    });

    // Expired (> 24h)
    expect(verifyWebhookSignature(signed, 'v1', now + 86_500_000, 86400, env)).toEqual({
      ok: false,
      reason: 'expired_signature',
    });

    // Future (> 300s)
    expect(verifyWebhookSignature(signed, 'v1', now - 400_000, 86400, env)).toEqual({
      ok: false,
      reason: 'future_timestamp',
    });
  });

  it('enforces HMAC signature and prevents failed -> processing regression in i2v-webhook', async () => {
    h.env.WEBHOOK_SECRET = 'webhook-test-secret';
    h.env.S3_ENDPOINT = 'https://s3.test';
    h.updates = [];
    h.video = { id: 'v1', job_id: 'local-v1-abc', status: 'processing', final_video_url: undefined };

    // Missing signature -> 403
    const unsignedReq = new Request('https://app.test/api/i2v-webhook/v1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'local-v1-abc', status: 'COMPLETED', files: [] }),
    });
    const r403 = await webhookPost({ request: unsignedReq, params: { id: 'v1' } } as any);
    expect(r403.status).toBe(403);
    expect(h.updates).toHaveLength(0);

    // Valid signature completes
    const signedUrl = signCallbackUrl('https://app.test/api/i2v-webhook/v1', 'v1', Date.now(), h.env);
    const signedReq = new Request(signedUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: 'local-v1-abc',
        status: 'COMPLETED',
        files: [{ type: 's3_url', filename: 'out.mp4', data: 'https://s3.test/out.mp4' }],
      }),
    });
    const r201 = await webhookPost({ request: signedReq, params: { id: 'v1' } } as any);
    expect(r201.status).toBe(201);
    expect(h.video.status).toBe('completed');

    // Failed video ignores delayed processing callback
    h.updates = [];
    h.video = { id: 'v1', job_id: 'local-v1-abc', status: 'failed' };
    const signedUrl2 = signCallbackUrl('https://app.test/api/i2v-webhook/v1', 'v1', Date.now(), h.env);
    const regressReq = new Request(signedUrl2, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'local-v1-abc', status: 'PROCESSING' }),
    });
    const rReg = await webhookPost({ request: regressReq, params: { id: 'v1' } } as any);
    expect(rReg.status).toBe(200);
    expect((await rReg.json()).ignored).toBe('video already failed');
    expect(h.updates).toHaveLength(0);
  });
});

describe('kickoff state guards', () => {
  beforeEach(() => {
    delete h.env.WEBHOOK_SECRET;
  });

  const callKickoff = (id: string) =>
    kickoffPost({
      request: new Request('https://app.test/api/i2v/kickoff', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      }),
      locals: { user: { id: 'u1', username: 'alice', roles: ['free'] } },
    } as any);

  it('returns 400 when video is already in_queue or processing', async () => {
    for (const status of ['in_queue', 'processing']) {
      h.video = { id: 'v1', user_id: 'u1', status };
      const res = await callKickoff('v1');
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('already processing');
    }
  });

  it('returns 409 invalid_state for completed or deleted videos', async () => {
    for (const status of ['completed', 'deleted']) {
      h.video = { id: 'v1', user_id: 'u1', status };
      const res = await callKickoff('v1');
      expect(res.status).toBe(409);
      expect((await res.json()).errorCode).toBe('invalid_state');
    }
  });
});
