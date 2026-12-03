import type { RequestHandler } from '@sveltejs/kit';
import { getAdminSettings, getVideoById, updateVideo } from '$lib/db';
import { generatePromptRelaySegments } from '$lib/imageRecognition';
import { toOriginalUrl } from '$lib/serverImageUrl';
import { jsonServerError } from '$lib/server/safe-error';
import { normalizeLocale } from '$lib/locale';
import { aiActionRateLimiter } from '$lib/rateLimit';
import { maxRelayFrames, userHasAdvancedFeatures } from '$lib/submissionGate';

export const POST: RequestHandler = async ({ params, request, locals }) => {
  try {
    if (!locals.user) {
      return new Response(JSON.stringify({ error: 'authentication required' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const limit = aiActionRateLimiter.consume(locals.user.id);
    if (!limit.allowed) {
      return new Response(JSON.stringify({ error: 'Too many requests, try again later' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': String(limit.retryAfterSeconds) },
      });
    }

    const id = params.id;
    if (!id) {
      return new Response(JSON.stringify({ error: 'missing id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const video = await getVideoById(id);
    if (!video) {
      return new Response(JSON.stringify({ error: 'not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isAdmin = locals.user.roles?.includes('admin');
    if (video.user_id !== locals.user.id && !isAdmin) {
      return new Response(JSON.stringify({ error: 'access denied' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Only pre-submission entries may have their relay plan rewritten: once kickoff has
    // passed the tier/quota gates, the stored segments decide the render length, so a late
    // write here would bypass those gates (same rule as /api/video/update for prompts).
    if (video.status !== 'uploaded') {
      return new Response(JSON.stringify({ error: 'entry not editable', errorCode: 'not_editable' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await request.json().catch(() => ({}));
    const totalFramesRaw = Number(body?.totalFrames);
    // Accept any 4n+1 value between 81 and 177; default to 81
    const totalFrames = (Number.isInteger(totalFramesRaw) && totalFramesRaw >= 81 && totalFramesRaw <= 177 && (totalFramesRaw - 1) % 4 === 0)
      ? totalFramesRaw
      : 81;
    const locale = normalizeLocale(body?.locale);

    // Same per-tier cap that kickoff enforces on the relay total (free 121 / advanced 177).
    const settings = await getAdminSettings();
    const maxFrames = maxRelayFrames(userHasAdvancedFeatures(locals.user.roles, settings));
    if (totalFrames > maxFrames) {
      return new Response(
        JSON.stringify({ error: `Total relay frames (${totalFrames}) exceeds the maximum of ${maxFrames} for your account tier.` }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const imageUrl = toOriginalUrl(video.original_image_url);
    const lastImageUrl = video.last_image_url ? toOriginalUrl(video.last_image_url) : undefined;

    const result = await generatePromptRelaySegments(
      imageUrl,
      lastImageUrl,
      totalFrames,
      18,
      locals.user.id,
      id,
      locale
    );

    if (!result) {
      return new Response(
        JSON.stringify({ error: 'analysis_unavailable', errorCode: 'analysis_unavailable' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Persist the generated segments immediately so they survive a page reload.
    // Only overwrite the prompt with a NON-EMPTY globalPrompt — never let a
    // blank AI response wipe a prompt the user already wrote.
    const globalPrompt = (result.globalPrompt || '').trim();
    const patch: any = {
      additional_options: {
        ...(video.additional_options || {}),
        prompt_relay_mode: true,
        prompt_relay_segments: result.segments,
      },
    };
    if (globalPrompt) {
      patch.prompt = globalPrompt;
    }
    await updateVideo(id, patch);

    return new Response(
      JSON.stringify({ success: true, globalPrompt: result.globalPrompt, segments: result.segments }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return jsonServerError('[analyze-relay] Error:', err);
  }
};
