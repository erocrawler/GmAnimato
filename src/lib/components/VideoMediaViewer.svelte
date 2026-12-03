<script lang="ts">
  import { _ } from 'svelte-i18n';
  import { hasVideoReferenceMedia } from '$lib/reuseVideo';

  let { video }: { video: any } = $props();
  let showOriginal = $state(false);

  const isCompletedWithVideo = $derived(
    video.status === 'completed' && Boolean(video.final_video_url)
  );
  const hasOriginalMedia = $derived(hasVideoReferenceMedia(video));
  const isRef2v = $derived(video.additional_options?.ref2v === true);
  const hasRef2vMedia = $derived(
    Boolean(
      video.additional_options?.ref_video_url ||
        video.additional_options?.ref_audio_url ||
        (Array.isArray(video.additional_options?.ref_image_urls) &&
          video.additional_options.ref_image_urls.length > 0)
    )
  );
</script>

{#if isCompletedWithVideo && hasOriginalMedia}
  <div class="flex justify-end">
    <button
      class="btn btn-sm gap-2"
      onclick={() => (showOriginal = !showOriginal)}
    >
      {#if showOriginal}
        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {$_('videoDetail.showVideo')}
      {:else}
        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        {$_('videoDetail.showOriginal')}
      {/if}
    </button>
  </div>
{/if}

<div class="card bg-base-100 shadow-xl">
  <figure class="bg-base-300">
    {#if (showOriginal || !isCompletedWithVideo) && hasOriginalMedia}
      <!-- daisyUI <figure> is display:flex (row) — ALL Show Original
           content must live inside ONE w-full shrink-0 wrapper, or the
           siblings shrink and the ref images collapse to a few px. -->
      <div class="w-full shrink-0">
        {#if isRef2v}
          {#if hasRef2vMedia}
            <div class="w-full p-4 space-y-3">
              {#if video.additional_options?.ref_video_url}
                <div>
                  <p class="text-xs text-center mb-2 font-semibold">{$_('videoDetail.refVideo')}</p>
                  <video
                    src={video.additional_options.ref_video_url}
                    controls
                    muted
                    playsinline
                    class="w-full rounded-lg object-contain bg-base-200"
                    style="max-height: 580px"
                  ></video>
                </div>
              {/if}
              {#if video.additional_options?.ref_image_urls?.length}
                <div class="grid grid-cols-3 gap-2">
                  {#each video.additional_options.ref_image_urls as refUrl, i}
                    <img
                      src={refUrl}
                      alt="ref {i + 1}"
                      class="w-full rounded-lg object-contain bg-base-200"
                      style="max-height: 200px"
                    />
                  {/each}
                </div>
              {/if}
              {#if video.additional_options?.ref_audio_url}
                <div class="w-full flex items-center gap-3 rounded-lg bg-base-200 p-3">
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs opacity-70 truncate">{$_('review.ref2v.audioLabel')} · &lt;Audio 1&gt;</p>
                    <audio controls src={video.additional_options.ref_audio_url} class="w-full h-8"></audio>
                  </div>
                </div>
              {/if}
            </div>
          {:else if video.original_image_url}
            <img src={video.original_image_url} alt="Original" class="w-full max-h-[600px] object-contain" />
          {:else}
            <div class="h-96 flex items-center justify-center">
              <span class="text-lg opacity-60">{$_('videoDetail.noVideoAvailable')}</span>
            </div>
          {/if}
        {:else if video.last_image_url}
          <!-- FL2V Mode: Show both first and last frames -->
          <div class="grid grid-cols-2 gap-2 p-4 w-full">
            <div>
              <p class="text-xs text-center mb-2 font-semibold">{$_('review.firstFrame')}</p>
              <img src={video.original_image_url} alt="First Frame" class="w-full rounded-lg object-contain" style="max-height: 580px" />
            </div>
            <div>
              <p class="text-xs text-center mb-2 font-semibold">{$_('review.lastFrame')}</p>
              <img src={video.last_image_url} alt="Last Frame" class="w-full rounded-lg object-contain" style="max-height: 580px" />
            </div>
          </div>
        {:else}
          <!-- I2V Mode: Show single image -->
          <img src={video.original_image_url} alt="Original" class="w-full max-h-[600px] object-contain" />
        {/if}
      </div>
    {:else if isCompletedWithVideo}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video src={video.final_video_url} controls class="w-full max-h-[600px]" autoplay loop></video>
    {:else}
      <div class="h-96 flex items-center justify-center w-full">
        <span class="text-lg opacity-60">{$_('videoDetail.noVideoAvailable')}</span>
      </div>
    {/if}
  </figure>
</div>
