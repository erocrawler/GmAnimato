import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  videos: new Map<string, any>(),
  deletedSessions: [] as string[],
}));

vi.mock('$lib/db', () => ({
  deleteSession: async (token: string) => {
    h.deletedSessions.push(token);
    return true;
  },
  getVideoById: async (id: string) => h.videos.get(id),
  toggleLike: async () => ({ likesCount: 1, isLiked: true }),
  db: {
    getVideoById: async (id: string) => h.videos.get(id),
    getPublishedVideos: async () => ({
      videos: Array.from(h.videos.values()).filter(
        (v) => v.is_published && v.status === 'completed' && !(v.is_nsfw && v.is_photo_realistic)
      ),
      total: 0,
      page: 1,
      pageSize: 1000,
      totalPages: 1,
    }),
  },
}));
vi.mock('$lib/session', () => ({ JWT_ENABLED: false }));

import { POST as logoutPost } from '../src/routes/api/logout/+server';
import { POST as likePost } from '../src/routes/api/video/[id]/like/+server';
import { GET as shortCountGet } from '../src/routes/api/gallery/short/count/+server';
import { substituteTemplatePlaceholders } from '../src/lib/workflowUtils';
import { POST as templatePeekPost } from '../src/routes/api/admin/template-peek/+server';

describe('security hardening regressions', () => {
  beforeEach(() => {
    h.videos.clear();
    h.deletedSessions = [];
  });

  it('logout deletes non-JWT session cookie token in addition to refresh_token', async () => {
    const deletedCookies: string[] = [];
    await expect(
      logoutPost({
        cookies: {
          get: (name: string) =>
            name === 'session' ? 'opaque-session-token' : name === 'refresh_token' ? 'refresh-tok' : undefined,
          delete: (name: string) => deletedCookies.push(name),
        },
      } as any)
    ).rejects.toMatchObject({ status: 303, location: '/login' });

    expect(h.deletedSessions).toContain('refresh-tok');
    expect(h.deletedSessions).toContain('opaque-session-token');
    expect(deletedCookies).toEqual(['session', 'refresh_token']);
  });

  it('/api/video/[id]/like returns 404 for unpublished, incomplete, or NSFW photo-realistic videos', async () => {
    const user = { id: 'u2', username: 'bob', roles: ['free'] };
    for (const badVideo of [
      { id: 'v-priv', user_id: 'u1', is_published: false, status: 'completed' },
      { id: 'v-proc', user_id: 'u1', is_published: true, status: 'processing' },
      { id: 'v-nsfw', user_id: 'u1', is_published: true, status: 'completed', is_nsfw: true, is_photo_realistic: true },
    ]) {
      h.videos.set(badVideo.id, badVideo);
      const res = await likePost({ params: { id: badVideo.id }, locals: { user } } as any);
      expect(res.status).toBe(404);
    }

    h.videos.set('v-ok', { id: 'v-ok', user_id: 'u1', is_published: true, status: 'completed', is_nsfw: false });
    const okRes = await likePost({ params: { id: 'v-ok' }, locals: { user } } as any);
    expect(okRes.status).toBe(200);
  });

  it('/api/gallery/short/count returns count: -1 for non-public or incomplete cursors', async () => {
    h.videos.set('v-priv', { id: 'v-priv', is_published: false, status: 'completed', created_at: '2026-01-01T00:00:00Z' });
    h.videos.set('v-inc', { id: 'v-inc', is_published: true, status: 'uploaded', created_at: '2026-01-01T00:00:00Z' });
    h.videos.set('v-nsfw', {
      id: 'v-nsfw',
      is_published: true,
      status: 'completed',
      is_nsfw: true,
      is_photo_realistic: true,
      created_at: '2026-01-01T00:00:00Z',
    });

    for (const id of ['v-priv', 'v-inc', 'v-nsfw']) {
      const res = await shortCountGet({
        locals: { user: { id: 'u1' } },
        url: new URL(`https://app.test/api/gallery/short/count?since=${id}`),
      } as any);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ count: -1 });
    }
  });

  it("substituteTemplatePlaceholders is safe against $' / $& patterns and nested {seed} in prompts", () => {
    const template = '{"prompt":"{positive_prompt}","seed":{seed}}';
    const prompt = "price $100 $' $& $` literal {seed} {negative_prompt}";
    const out = substituteTemplatePlaceholders(template, {
      positive_prompt: prompt,
      seed: 42,
      negative_prompt: 'bad',
    });
    const parsed = JSON.parse(out);
    expect(parsed.prompt).toBe(prompt);
    expect(parsed.seed).toBe(42);
  });

  it('/api/admin/template-peek confines reads to data/ and blocks sensitive data files', async () => {
    const adminLocals = { user: { id: 'admin1', username: 'root', roles: ['admin'] } };

    // Escape outside data/
    await expect(
      templatePeekPost({
        locals: adminLocals,
        request: new Request('https://app.test/api/admin/template-peek', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ templatePath: '../package.json' }),
        }),
      } as any)
    ).rejects.toMatchObject({ status: 400 });

    // Blocked internal data files
    for (const blocked of ['data/users.json', 'data/videos.json', 'data/admin_settings.json']) {
      await expect(
        templatePeekPost({
          locals: adminLocals,
          request: new Request('https://app.test/api/admin/template-peek', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ templatePath: blocked }),
          }),
        } as any)
      ).rejects.toMatchObject({ status: 403 });
    }

    // Valid temporary template inside real data/ dir succeeds (clean up afterwards)
    const dataDir = path.resolve(process.cwd(), 'data');
    await fs.mkdir(dataDir, { recursive: true });
    const tmpName = `_vitest_peek_${Date.now()}.json`;
    const tmpPath = path.join(dataDir, tmpName);
    await fs.writeFile(tmpPath, JSON.stringify({ '1': { class_type: 'SaveVideo', inputs: {} } }), 'utf8');
    try {
      const res = await templatePeekPost({
        locals: adminLocals,
        request: new Request('https://app.test/api/admin/template-peek', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ templatePath: `data/${tmpName}` }),
        }),
      } as any);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.exists).toBe(true);
      expect(body.jsonValid).toBe(true);
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  });
});
