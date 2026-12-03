import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_IMAGE_BYTES } from '../src/lib/mediaLimits';

const h = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
}));

vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('sharp', () => ({
  default: () => {
    const chain = {
      resize: () => chain,
      avif: () => chain,
      webp: () => chain,
      png: () => chain,
      jpeg: () => chain,
      toBuffer: async () => Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    };
    return chain;
  },
}));

import { GET } from '../src/routes/image/[...path]/+server';
import { imageResizeRateLimiter } from '../src/lib/rateLimit';

function makeEvent(path: string, width = '480', accept = 'image/png') {
  return {
    params: { path },
    url: new URL(`https://app.test/image/${path}?w=${width}`),
    request: new Request(`https://app.test/image/${path}?w=${width}`, {
      headers: { accept },
    }),
    getClientAddress: () => '127.0.0.1',
  } as any;
}

describe('/image/[...path] proxy hardening', () => {
  beforeEach(() => {
    imageResizeRateLimiter.reset();
    h.env.S3_ENDPOINT = 'https://s3.test';
    h.env.S3_BUCKET = 'gmanimato';
    delete h.env.S3_ALLOWED_BUCKETS;
    vi.restoreAllMocks();
  });

  it('rejects path traversal and disallowed buckets with 404', async () => {
    await expect(GET(makeEvent('../etc/passwd'))).rejects.toMatchObject({ status: 404 });
    await expect(GET(makeEvent('gmanimato/../../secret.png'))).rejects.toMatchObject({ status: 404 });
    await expect(GET(makeEvent('other-bucket/photo.png'))).rejects.toMatchObject({ status: 404 });
  });

  it('rejects SVG and non-image MIME types with 415', async () => {
    vi.stubGlobal('fetch', async () => new Response('<svg/>', {
      status: 200,
      headers: { 'content-type': 'image/svg+xml' },
    }));
    await expect(GET(makeEvent('gmanimato/pic.svg'))).rejects.toMatchObject({ status: 415 });

    vi.stubGlobal('fetch', async () => new Response('video-bytes', {
      status: 200,
      headers: { 'content-type': 'video/mp4' },
    }));
    await expect(GET(makeEvent('gmanimato/vid.mp4'))).rejects.toMatchObject({ status: 415 });
  });

  it('rejects images larger than MAX_IMAGE_BYTES with 413', async () => {
    vi.stubGlobal('fetch', async () => new Response('x', {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'content-length': String(MAX_IMAGE_BYTES + 1),
      },
    }));
    await expect(GET(makeEvent('gmanimato/huge.png'))).rejects.toMatchObject({ status: 413 });
  });

  it('sets X-Content-Type-Options: nosniff and preserves public immutable Cache-Control', async () => {
    vi.stubGlobal('fetch', async () => new Response(Uint8Array.from([1, 2, 3, 4]), {
      status: 200,
      headers: { 'content-type': 'image/png', 'content-length': '4' },
    }));
    const res = await GET(makeEvent('gmanimato/photo.png', '480', 'image/png'));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });
});
