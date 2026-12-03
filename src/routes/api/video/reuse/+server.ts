import type { RequestHandler } from '@sveltejs/kit';
import { createVideoEntryForReview } from '$lib/videoEntryCreation';
import { normalizeMediaRef } from '$lib/mediaPath';

const MAX_REF_IMAGE_URLS = 6;
const MAX_ADDITIONAL_OPTIONS_JSON_BYTES = 16_384;
const ALLOWED_MODES = new Set(['i2v', 'fl2v', 'ref2v']);
const ALLOWED_OPTION_KEYS = new Set([
  'ref2v',
  'ref_video_url',
  'ref_video_name',
  'ref_video_has_audio',
  'ref_video_duration',
  'ref_audio_url',
  'ref_audio_name',
  'ref_image_urls',
  'ref_image_names',
  'ref2v_aspect',
  'ref2v_follow_duration',
  'motion_scale',
  'freelong_blend_strength',
  'prompt_relay_mode',
  'prompt_relay_segments',
]);

export const POST: RequestHandler = async ({ request, locals }) => {
  try {
    if (!locals.user) {
      return new Response(JSON.stringify({ error: 'unauthenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }

    const body = await request.json();
    const mode = body?.mode || 'i2v';
    const rawOriginalImageUrl = body?.originalImageUrl;
    const rawLastImageUrl = body?.lastImageUrl;
    const prompt = typeof body?.prompt === 'string' ? body.prompt : undefined;

    const badRequest = (error: string) =>
      new Response(JSON.stringify({ error }), { status: 400, headers: { 'Content-Type': 'application/json' } });

    if (typeof mode !== 'string' || !ALLOWED_MODES.has(mode)) {
      return badRequest('invalid mode');
    }

    let additionalOptions: Record<string, any> | undefined;
    if (body?.additionalOptions !== undefined) {
      if (!body.additionalOptions || typeof body.additionalOptions !== 'object' || Array.isArray(body.additionalOptions)) {
        return badRequest('additionalOptions must be an object');
      }
      const filtered: Record<string, any> = {};
      for (const key of Object.keys(body.additionalOptions)) {
        if (ALLOWED_OPTION_KEYS.has(key)) {
          filtered[key] = body.additionalOptions[key];
        }
      }
      if (JSON.stringify(filtered).length > MAX_ADDITIONAL_OPTIONS_JSON_BYTES) {
        return badRequest('additionalOptions too large');
      }
      additionalOptions = filtered;
    }

    // Every URL stored here is later fetched / probed by the server (analysis, kickoff, workflow build),
    // so only this site's own /media/... paths are accepted, never an arbitrary external address.
    // For ref2v, originalImageUrl is optional (text-only or ref-media-only reuse).
    let originalImageUrl: string | undefined;
    if (rawOriginalImageUrl != null && rawOriginalImageUrl !== '') {
      const safeOrig = normalizeMediaRef(rawOriginalImageUrl);
      if (!safeOrig) return badRequest('originalImageUrl must be a /media/... path');
      originalImageUrl = safeOrig;
    } else if (mode !== 'ref2v') {
      return badRequest('missing originalImageUrl');
    }

    if (mode === 'fl2v' && !rawLastImageUrl) return badRequest('missing lastImageUrl for fl2v mode');
    let lastImageUrl: string | undefined;
    if (rawLastImageUrl != null && rawLastImageUrl !== '') {
      const safeLast = normalizeMediaRef(rawLastImageUrl);
      if (!safeLast) return badRequest('lastImageUrl must be a /media/... path');
      lastImageUrl = safeLast;
    }

    if (additionalOptions) {
      for (const key of ['ref_video_url', 'ref_audio_url'] as const) {
        const v = additionalOptions[key];
        if (v == null || v === '') continue;
        const safe = normalizeMediaRef(v);
        if (!safe) return badRequest(`${key} must be a /media/... path`);
        additionalOptions[key] = safe;
      }
      const refImages = additionalOptions.ref_image_urls;
      if (refImages != null) {
        if (!Array.isArray(refImages) || refImages.length > MAX_REF_IMAGE_URLS) {
          return badRequest('ref_image_urls must be a list of /media/... paths');
        }
        const safeImages: string[] = [];
        for (const u of refImages) {
          const safe = normalizeMediaRef(u);
          if (!safe) return badRequest('ref_image_urls must be a list of /media/... paths');
          safeImages.push(safe);
        }
        additionalOptions.ref_image_urls = safeImages;
      }
    }

    // Create video entry without auto recognition (manual analysis on review page)
    const result = await createVideoEntryForReview({
      userId: locals.user.id,
      mode: mode as 'i2v' | 'fl2v' | 'ref2v',
      originalImageUrl,
      lastImageUrl,
      prompt,
      additionalOptions
    });

    if (!result.success) {
      return new Response(JSON.stringify({ error: result.error }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ success: true, entry: result.entry }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('Reuse image error:', error);
    return new Response(JSON.stringify({ error: 'failed to create video entry' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
};
