export function hasVideoReferenceMedia(video: any): boolean {
  if (!video) return false;
  const opts = video.additional_options;
  return Boolean(
    video.original_image_url ||
      opts?.ref_video_url ||
      opts?.ref_audio_url ||
      (Array.isArray(opts?.ref_image_urls) && opts.ref_image_urls.length > 0)
  );
}

export function canReuseVideo(video: any): boolean {
  if (!video) return false;
  if (video.additional_options?.ref2v === true) {
    return hasVideoReferenceMedia(video) || Boolean(video.prompt?.trim());
  }
  return Boolean(video.original_image_url);
}

export function buildReusePayload(video: any) {
  const isRef2v = video.additional_options?.ref2v === true;
  if (isRef2v) {
    return {
      mode: 'ref2v' as const,
      originalImageUrl: video.original_image_url || undefined,
      prompt: video.prompt || '',
      additionalOptions: video.additional_options || undefined,
    };
  }
  if (video.last_image_url) {
    return {
      mode: 'fl2v' as const,
      originalImageUrl: video.original_image_url,
      lastImageUrl: video.last_image_url,
      prompt: video.prompt || '',
      additionalOptions: video.additional_options || undefined,
    };
  }
  return {
    mode: 'i2v' as const,
    originalImageUrl: video.original_image_url,
    prompt: video.prompt || '',
    additionalOptions: video.additional_options || undefined,
  };
}

export async function reuseVideoEntry(
  video: any
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const res = await fetch('/api/video/reuse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildReusePayload(video)),
  });
  if (res.ok) {
    const result = await res.json();
    return { ok: true, id: result.entry.id };
  }
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error || 'Unknown error' };
}
