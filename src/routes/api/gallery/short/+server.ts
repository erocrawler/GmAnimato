import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPublishedVideos, getGalleryState, setGalleryState } from '$lib/db';
import { toPublicVideo } from '$lib/publicVideo';

export const GET: RequestHandler = async ({ locals, url }) => {
  if (!locals.user) {
    throw error(401, 'Unauthorized');
  }

  const parsedLimit = parseInt(url.searchParams.get('limit') || '10', 10);
  const limit = Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.min(parsedLimit, 30) : 10;
  const afterId = url.searchParams.get('after') || undefined;
  const aroundId = url.searchParams.get('around') || undefined;
  const rawSort = url.searchParams.get('sort');
  const sortBy: 'date' | 'likes' = rawSort === 'likes' ? 'likes' : 'date';
  const filter = url.searchParams.get('filter') === 'liked' ? 'liked' : 'all';

  const likedBy = filter === 'liked' ? locals.user.id : undefined;
  const isNsfw = undefined;

  // Determine cursor mode
  let startAtId: string | undefined;
  let afterValue: string | undefined;

  if (aroundId) {
    // "Resume position" — start from this video (inclusive)
    startAtId = aroundId;
  } else {
    afterValue = afterId;
  }

  const result = await getPublishedVideos({
    page: 1,
    pageSize: limit,
    likedBy,
    currentUserId: locals.user.id,
    isNsfw,
    sortBy,
    afterValue,
    startAtId,
  });

  return json({
    videos: result.videos.map(toPublicVideo),
    hasMore: result.page < result.totalPages,
  });
};

// Save gallery state (last viewed position, history, etc.)
export const POST: RequestHandler = async ({ locals, request }) => {
  if (!locals.user) {
    throw error(401, 'Unauthorized');
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    throw error(400, 'Invalid JSON');
  }
  const sanitizeId = (v: unknown): string | undefined =>
    typeof v === 'string' && v.trim().length > 0 && v.length <= 100 ? v.trim() : undefined;

  const lastVideoId = sanitizeId(body?.lastVideoId);
  const newestSeenId = sanitizeId(body?.newestSeenId);
  const rawHistory = body?.history;
  const history = Array.isArray(rawHistory)
    ? rawHistory
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 100)
        .slice(0, 20)
    : undefined;

  // Merge with existing state
  const existing = await getGalleryState(locals.user.id) || {};
  const newState = {
    ...existing,
    lastVideoAt: new Date().toISOString(),
    lastVideoId: lastVideoId ?? existing.lastVideoId,
    newestSeenId: newestSeenId ?? existing.newestSeenId,
    lastVisitAt: new Date().toISOString(),
    history: history ?? existing.history,
  };

  // Cap history at 20 entries
  if (Array.isArray(newState.history) && newState.history.length > 20) {
    newState.history = newState.history.slice(0, 20);
  }

  await setGalleryState(locals.user.id, newState);
  return json({ ok: true });
};
