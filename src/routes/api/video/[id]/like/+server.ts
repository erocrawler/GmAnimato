import type { RequestHandler } from '@sveltejs/kit';
import { getVideoById, toggleLike } from '$lib/db';
import { jsonServerError } from '$lib/server/safe-error';

export const POST: RequestHandler = async ({ params, locals }) => {
  try {
    // Check authentication
    if (!locals.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { 
        status: 401, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    const videoId = params.id;
    if (!videoId) {
      return new Response(JSON.stringify({ error: 'missing id' }), { 
        status: 400, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    const existing = await getVideoById(videoId);
    if (
      !existing ||
      !existing.is_published ||
      existing.status !== 'completed' ||
      (existing.is_nsfw === true && existing.is_photo_realistic === true)
    ) {
      return new Response(JSON.stringify({ error: 'Video not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Toggle like and get updated information in one call
    const result = await toggleLike(videoId, locals.user.id);

    if (!result) {
      return new Response(JSON.stringify({ error: 'Video not found' }), { 
        status: 404, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    return new Response(JSON.stringify({ 
      success: true, 
      likesCount: (result as any).likesCount,
      isLiked: (result as any).isLiked
    }), { 
      headers: { 'Content-Type': 'application/json' } 
    });
  } catch (err) {
    return jsonServerError('[Video Like] Error', err);
  }
};
