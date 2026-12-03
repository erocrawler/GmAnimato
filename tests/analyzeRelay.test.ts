import { beforeEach, describe, expect, it, vi } from 'vitest';

// analyze-relay must only run on pre-submission entries and respect the tier's relay-frame cap.
const h = vi.hoisted(() => ({
  video: null as any,
  settings: {} as any,
  updates: [] as any[],
  llmCalls: [] as number[],
}));

vi.mock('$lib/db', () => ({
  getVideoById: async () => h.video,
  getAdminSettings: async () => h.settings,
  updateVideo: async (id: string, patch: any) => { h.updates.push({ id, patch }); return { id, ...patch }; },
}));
vi.mock('$lib/imageRecognition', () => ({
  generatePromptRelaySegments: async (_a: string, _b: string | undefined, totalFrames: number) => {
    h.llmCalls.push(totalFrames);
    return { globalPrompt: 'a prompt', segments: [{ prompt: 's', frames: totalFrames }] };
  },
}));
vi.mock('$lib/serverImageUrl', () => ({ toOriginalUrl: (u: string) => u }));

import { POST } from '../src/routes/api/video/[id]/analyze-relay/+server';
import { aiActionRateLimiter } from '../src/lib/rateLimit';

const free = { id: 'u1', username: 'alice', email: 'a@x', roles: ['free'] };
const paid = { id: 'u1', username: 'alice', email: 'a@x', roles: ['gold'] };

function call(user: any, body: any) {
  const request = new Request('http://x/api/video/v1/analyze-relay', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST({ params: { id: 'v1' }, request, locals: { user } } as any);
}

describe('analyze-relay', () => {
  beforeEach(() => {
    aiActionRateLimiter.reset?.();
    h.updates = []; h.llmCalls = [];
    h.video = { id: 'v1', user_id: 'u1', status: 'uploaded', original_image_url: '/media/wan/a.png', additional_options: {} };
    h.settings = { roles: [{ name: 'free' }, { name: 'gold', allowAdvancedFeatures: true }, { name: 'admin' }] };
  });

  for (const status of ['in_queue', 'processing', 'completed', 'failed', 'deleted']) {
    it(`409 and no writes once the entry is ${status}`, async () => {
      h.video.status = status;
      const res = await call(free, { totalFrames: 81 });
      expect(res.status).toBe(409);
      expect(h.llmCalls).toEqual([]);
      expect(h.updates).toEqual([]);
    });
  }

  it('free tier cannot request more than 121 relay frames', async () => {
    const res = await call(free, { totalFrames: 177 });
    expect(res.status).toBe(403);
    expect(h.llmCalls).toEqual([]);
    expect(h.updates).toEqual([]);
  });

  it('free tier may request up to 121 frames', async () => {
    const res = await call(free, { totalFrames: 121 });
    expect(res.status).toBe(200);
    expect(h.llmCalls).toEqual([121]);
    expect(h.updates).toHaveLength(1);
  });

  it('advanced tier may request 177 frames', async () => {
    const res = await call(paid, { totalFrames: 177 });
    expect(res.status).toBe(200);
    expect(h.llmCalls).toEqual([177]);
  });

  it('non-owner is still refused', async () => {
    const res = await call({ ...free, id: 'someone-else' }, { totalFrames: 81 });
    expect(res.status).toBe(403);
    expect(h.updates).toEqual([]);
  });
});
