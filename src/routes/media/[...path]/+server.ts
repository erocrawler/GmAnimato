import type { RequestHandler } from '@sveltejs/kit';
import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { isSafeBucketMediaPath } from '$lib/mediaPath';

const SAFE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);

function sanitizeMediaMime(raw: string | null): { contentType: string; forceAttachment: boolean } {
  const mime = (raw ?? '').split(';', 1)[0].trim().toLowerCase();
  if (!mime) return { contentType: 'application/octet-stream', forceAttachment: false };
  if (SAFE_IMAGE_MIMES.has(mime)) return { contentType: mime, forceAttachment: false };
  if ((mime.startsWith('video/') || mime.startsWith('audio/')) && /^[a-z0-9.+\/-]+$/.test(mime)) {
    return { contentType: mime, forceAttachment: false };
  }
  return { contentType: 'application/octet-stream', forceAttachment: true };
}

/**
 * Media proxy that maps /media/* to S3_ENDPOINT/*
 * This bypasses CORS restrictions for browser-side media loading (images and videos)
 * Supports HTTP Range requests for video streaming
 */
export const GET: RequestHandler = async ({ params, request }) => {
  try {
    const s3Endpoint = env.S3_ENDPOINT;
    
    if (!s3Endpoint) {
      throw error(500, 'S3_ENDPOINT not configured');
    }

    // Get the full path from the catch-all parameter
    const imagePath = params.path;
    
    if (!imagePath) {
      throw error(400, 'Missing image path');
    }

    // Only plain [A-Za-z0-9._-] segments and configured bucket prefix (when S3_BUCKET is set):
    // no traversal, encoding, cross-bucket access, or query smuggling into the S3 URL.
    if (!isSafeBucketMediaPath('/media/' + imagePath, env.S3_BUCKET, env.S3_ALLOWED_BUCKETS)) {
      throw error(404, 'Not found');
    }

    // Construct the full S3 URL
    const s3Url = `${s3Endpoint.replace(/\/+$/, '')}/${imagePath}`;

    // Forward Range header if present (for video streaming)
    const rangeHeader = request.headers.get('range');
    const fetchHeaders: HeadersInit = {};
    if (rangeHeader) {
      fetchHeaders['Range'] = rangeHeader;
    }

    // Fetch from S3
    const response = await fetch(s3Url, {
      headers: fetchHeaders
    });

    if (!response.ok && response.status !== 206) {
      throw error(response.status, `Failed to fetch image: ${response.statusText}`);
    }

    // Get content type; the body is streamed through, never buffered in memory
    const { contentType, forceAttachment } = sanitizeMediaMime(
      response.headers.get('content-type') || 'image/jpeg'
    );

    // Build response headers
    const responseHeaders: HeadersInit = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': 'Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    };
    if (forceAttachment) {
      responseHeaders['Content-Disposition'] = 'attachment';
    }

    // Forward range-related headers for video streaming
    const contentLength = response.headers.get('content-length');
    const contentRange = response.headers.get('content-range');
    const acceptRanges = response.headers.get('accept-ranges');

    if (contentLength) {
      responseHeaders['Content-Length'] = contentLength;
    }
    if (contentRange) {
      responseHeaders['Content-Range'] = contentRange;
    }
    if (acceptRanges) {
      responseHeaders['Accept-Ranges'] = acceptRanges;
    } else {
      // Default to supporting byte ranges for video streaming
      responseHeaders['Accept-Ranges'] = 'bytes';
    }

    // Return with appropriate status code (206 for partial content, 200 otherwise)
    return new Response(response.body, {
      status: response.status === 206 ? 206 : 200,
      headers: responseHeaders
    });
  } catch (err) {
    console.error('Media proxy error:', err);
    if (err && typeof err === 'object' && 'status' in err) {
      throw err;
    }
    throw error(500, 'Failed to proxy media');
  }
};
