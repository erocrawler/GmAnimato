import type { RequestHandler } from '@sveltejs/kit';
import { completeVideoIfNotFinal, getVideoById } from '$lib/db';
import { validateVideoEntry, formatValidationErrors } from '$lib/validation';
import { uploadBufferToS3 } from '$lib/s3';
import { resolveCallbackVideoUrl, describeRejectedHost } from '$lib/callbackUrl';
import { extractRef2VPosterFromResult } from '$lib/ref2vPoster';
import { jsonServerError } from '$lib/server/safe-error';
import { verifyWebhookSignature } from '$lib/webhookAuth';

const MAX_WEBHOOK_VIDEO_BYTES = 100 * 1024 * 1024;

function hasValidVideoMagicBytes(buffer: Buffer, ext: string): boolean {
  if (ext === 'mp4') {
    return buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
  }
  if (ext === 'webm') {
    return buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  return false;
}

export const POST: RequestHandler = async ({ request, params }) => {
  try {
    const id = params.id;
    if (!id) {
      return new Response(JSON.stringify({ error: 'missing video id' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }

    const sigCheck = verifyWebhookSignature(request.url, id);
    if (!sigCheck.ok) {
      console.warn(`[Webhook] Signature rejected for video ${id}: ${sigCheck.reason}`);
      return new Response(JSON.stringify({ error: 'invalid webhook signature' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }

    const body = await request.json();
    // The worker echoes back the `id` it was dispatched with — handler.py sends
    // `{"id": job_id, ...}`. For RunPod jobs that is the RunPod job id; for local
    // jobs /api/worker/task hands out `job.job_id` (i.e. `local-<video id>-<random>`).
    // Either way it must equal the video's stored job_id, which is what makes
    // clearing job_id a valid way to reject a superseded attempt's webhook.
    const webhook_job_id = body?.id as string | undefined;
    const status = body?.status as string | undefined;
    const files = body?.files as any[] | undefined;

    if (!webhook_job_id || !status) {
      return new Response(JSON.stringify({ error: 'missing id or status' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }

    const existing = await getVideoById(id);
    if (!existing) {
      console.error(`[Webhook] Video ${id} not found`);
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }

    // Verify the webhook is for this video
    if (webhook_job_id !== existing.job_id) {
      console.error(`[Webhook] Job ID mismatch for job. Expected: ${existing.job_id}, got: ${webhook_job_id}`);
      return new Response(JSON.stringify({ error: 'job id mismatch' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }

    // A finished or deleted video is final. A callback that arrives afterwards is a replay (or someone who knows the job id),
    // and must not overwrite its result or flip it to failed. Acknowledge it so a retrying worker stops. A retry / reopen
    // puts the video back to an active status first, and its callbacks are accepted again.
    if (existing.status === 'completed' || existing.status === 'deleted') {
      console.warn(`[Webhook] Ignoring callback for video ${id}: already ${existing.status}`);
      return new Response(JSON.stringify({ success: true, ignored: `video already ${existing.status}` }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    const rawStatus = status.toLowerCase();
    const normalizedStatus = rawStatus === 'success_no_files' ? 'failed' : rawStatus;

    // Validate status is one of the allowed values
    const allowedStatuses = ['processing', 'completed', 'failed'];
    if (!allowedStatuses.includes(normalizedStatus)) {
      console.error(`[Webhook] Invalid status '${status}' for video ${id}. Allowed: ${allowedStatuses.join(', ')}`);
      return new Response(
        JSON.stringify({ error: `Invalid status. Allowed: ${allowedStatuses.join(', ')}` }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Do not let a delayed fire-and-forget progress webhook resurrect a failed video
    if (existing.status === 'failed' && normalizedStatus === 'processing') {
      console.warn(`[Webhook] Ignoring late processing update for failed video ${id}`);
      return new Response(JSON.stringify({ success: true, ignored: 'video already failed' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    const patch: any = { status: normalizedStatus };
    
    // Set dequeued_at when transitioning to processing
    if (patch.status === 'processing' && existing.status !== 'processing' && !existing.dequeued_at) {
      patch.dequeued_at = new Date().toISOString();
    }
    
    // Handle progress updates
    const progress = body?.progress as any | undefined;
    if (progress && typeof progress === 'object') {
      if (typeof progress.percentage === 'number') {
        patch.progress_percentage = progress.percentage;
      }
      // Store detailed progress info
      patch.progress_details = {
        completed_nodes: progress.completed_nodes,
        total_nodes: progress.total_nodes,
        current_node: progress.current_node,
        current_node_progress: progress.current_node_progress
      };
    }
    
    // Extract video URL from files array if present. The address comes from the
    // callback body, so it is only accepted when it points at our own storage
    // (S3_ENDPOINT, converted to a /media/... path), is already an in-site
    // /media/... path, or matches S3_ALLOWED_URL_PREFIXES. Anything else is
    // ignored; a completion without any accepted URL then ends up failed below.
    if (files && Array.isArray(files)) {
      const videoFiles = files.filter(file =>
        file && file.type === 's3_url' &&
        file.filename &&
        (file.filename.endsWith('.mp4') || file.filename.endsWith('.webm'))
      );
      for (const videoFile of videoFiles) {
        if (!videoFile.data) continue;
        const accepted = resolveCallbackVideoUrl(videoFile.data);
        if (accepted) {
          patch.final_video_url = accepted;
          break;
        }
        console.warn(
          `[Webhook] Ignoring video URL for ${id}: host ${describeRejectedHost(videoFile.data)} is not our S3_ENDPOINT, a /media/ path or in S3_ALLOWED_URL_PREFIXES`
        );
      }
    }

    // Handle base64-encoded video payloads by uploading them to S3
    if (!patch.final_video_url && files && Array.isArray(files)) {
      const base64File = files.find(file =>
        file.type === 'base64' &&
        file.filename &&
        (file.filename.endsWith('.mp4') || file.filename.endsWith('.webm'))
      );

      if (base64File?.data) {
        try {
          const raw: string = typeof base64File.data === 'string' ? base64File.data.trim() : '';
          const base64Payload = raw.includes(',') ? raw.split(',').pop() : raw;
          const buffer = Buffer.from(base64Payload || '', 'base64');

          if (buffer.length === 0) {
            throw new Error('base64 payload empty');
          }
          if (buffer.length > MAX_WEBHOOK_VIDEO_BYTES) {
            throw new Error('base64 payload exceeds maximum size');
          }

          const originalName: string = base64File.filename || '';
          const ext = (originalName.includes('.') ? originalName.split('.').pop() || '' : '').toLowerCase();
          if (!hasValidVideoMagicBytes(buffer, ext)) {
            throw new Error('invalid video magic bytes');
          }

          const uploadedUrl = await uploadBufferToS3(buffer, ext);
          patch.final_video_url = uploadedUrl;
        } catch (err) {
          console.error(`[Webhook] Failed to upload base64 video for ${id}:`, err);
          patch.status = 'failed';
        }
      }
    }

    const finalStatus = patch.status;

    // If we still do not have a final video URL and this is a completion event, mark as failed
    if (!patch.final_video_url && (finalStatus === 'completed' || finalStatus === 'failed')) {
      patch.status = 'failed';
    }

    // Clear progress when job completes or fails
    if (finalStatus === 'completed' || finalStatus === 'failed') {
      patch.progress_percentage = null;
      patch.progress_details = null;
    }

    // Calculate processing time if we have a start time and processing completed
    if (existing.processing_started_at && finalStatus === 'completed') {
      const startTime = new Date(existing.processing_started_at).getTime();
      const endTime = Date.now();
      patch.processing_time_ms = endTime - startTime;
    }

    // Ref2V: once the generation completes, refresh the entry poster with the
    // first frame of the generated result video (the upload-time poster shows
    // the reference media). Best-effort — null on failure is simply skipped,
    // and the poster is folded into the SAME single update below.
    if (finalStatus === 'completed' && patch.final_video_url) {
      const posterUrl = await extractRef2VPosterFromResult(existing, patch.final_video_url);
      if (posterUrl) patch.original_image_url = posterUrl;
    }

    // Validate field lengths before updating
    const validationErrors = validateVideoEntry({
      final_video_url: patch.final_video_url,
      original_image_url: patch.original_image_url,
    });

    if (validationErrors.length > 0) {
      console.error(`[Webhook] Validation failed for video ${id}: ${formatValidationErrors(validationErrors)}`);
      return new Response(
        JSON.stringify({ error: formatValidationErrors(validationErrors) }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // The write itself carries the guard: it only matches while the row still holds this
    // job_id and has not reached a final status. The checks above are outside the statement,
    // so a concurrent retry / completion between them and this UPDATE would otherwise be
    // overwritten (the classic read-then-blind-write race). Zero affected rows means the row
    // moved on — acknowledge the callback so a retrying worker stops, and write nothing.
    const written = await completeVideoIfNotFinal(id, webhook_job_id, patch);
    if (!written) {
      console.warn(`[Webhook] Ignored callback for video ${id}: row already completed/deleted or job superseded`);
      return new Response(JSON.stringify({ success: true, ignored: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ success: true }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  } catch (err) {
    return jsonServerError('[Webhook] Error', err);
  }
};