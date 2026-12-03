import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  video: null as any,
  updates: [] as any[],
}));

vi.mock('$lib/db', () => ({
  getVideoById: async (id: string) => (h.video && h.video.id === id ? { ...h.video } : undefined),
  updateVideo: async (id: string, patch: any) => {
    h.updates.push({ id, patch });
    h.video = { ...h.video, ...patch };
    return h.video;
  },
}));

import { POST as updatePost } from '../src/routes/api/video/update/+server';
import { JsonFileDatabase } from '../src/lib/db-json';

describe('publish gate on /api/video/update and getPublishedVideos', () => {
  beforeEach(() => {
    h.updates = [];
    h.video = null;
  });

  const callUpdate = (body: any, userId = 'u1') =>
    updatePost({
      request: new Request('https://app.test/api/video/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      locals: { user: { id: userId, username: 'alice', roles: ['free'] } },
    } as any);

  it('rejects publishing any video whose status is not completed', async () => {
    for (const status of ['uploaded', 'in_queue', 'processing', 'failed', 'deleted']) {
      h.video = { id: 'v1', user_id: 'u1', status, is_published: false };
      const res = await callUpdate({ id: 'v1', is_published: true });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('completed');
      expect(h.updates).toHaveLength(0);
    }
  });

  it('allows unpublishing non-completed videos and publishing safe completed videos', async () => {
    h.video = { id: 'v1', user_id: 'u1', status: 'failed', is_published: true };
    const unpubRes = await callUpdate({ id: 'v1', is_published: false });
    expect(unpubRes.status).toBe(200);
    expect(h.video.is_published).toBe(false);

    h.updates = [];
    h.video = {
      id: 'v2',
      user_id: 'u1',
      status: 'completed',
      is_published: false,
      is_nsfw: true,
      is_photo_realistic: true,
    };
    const nsfwRes = await callUpdate({ id: 'v2', is_published: true });
    expect(nsfwRes.status).toBe(400);
    expect(h.updates).toHaveLength(0);

    h.video = {
      id: 'v3',
      user_id: 'u1',
      status: 'completed',
      is_published: false,
      is_nsfw: false,
      is_photo_realistic: false,
    };
    const okRes = await callUpdate({ id: 'v3', is_published: true });
    expect(okRes.status).toBe(200);
    expect(h.video.is_published).toBe(true);
  });

  it('JsonFileDatabase.getPublishedVideos excludes non-completed and NSFW photo-realistic rows', async () => {
    const db = new JsonFileDatabase();
    const readAllSpy = vi.spyOn(db as any, 'readAll').mockResolvedValue([
      {
        id: 'pub-ok',
        user_id: 'u1',
        status: 'completed',
        is_published: true,
        is_nsfw: false,
        is_photo_realistic: false,
        created_at: '2026-01-04T00:00:00Z',
      },
      {
        id: 'pub-anime-nsfw',
        user_id: 'u1',
        status: 'completed',
        is_published: true,
        is_nsfw: true,
        is_photo_realistic: false,
        created_at: '2026-01-03T00:00:00Z',
      },
      {
        id: 'pub-incomplete',
        user_id: 'u1',
        status: 'processing',
        is_published: true,
        is_nsfw: false,
        is_photo_realistic: false,
        created_at: '2026-01-02T00:00:00Z',
      },
      {
        id: 'pub-nsfw-photo',
        user_id: 'u1',
        status: 'completed',
        is_published: true,
        is_nsfw: true,
        is_photo_realistic: true,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'unpub',
        user_id: 'u1',
        status: 'completed',
        is_published: false,
        is_nsfw: false,
        is_photo_realistic: false,
        created_at: '2026-01-05T00:00:00Z',
      },
    ]);

    try {
      const page = await db.getPublishedVideos({ page: 1, pageSize: 20 });
      expect(page.videos.map((v) => v.id)).toEqual(['pub-ok', 'pub-anime-nsfw']);
      expect(page.total).toBe(2);
    } finally {
      readAllSpy.mockRestore();
    }
  });
});
