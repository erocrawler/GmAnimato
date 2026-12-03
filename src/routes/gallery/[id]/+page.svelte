<script lang="ts">
  import { goto } from '$app/navigation';
  import { _ } from 'svelte-i18n';
  import { canReuseVideo, reuseVideoEntry } from '$lib/reuseVideo';
  import VideoMetadata from '$lib/components/VideoMetadata.svelte';
  import VideoMediaViewer from '$lib/components/VideoMediaViewer.svelte';
  import DownloadDropdown from '$lib/components/DownloadDropdown.svelte';

  let { data } = $props<{ data: { video: any; user?: any; relatedVideos: any[]; author?: { id: string; username: string } | null; workflow?: any | null; loraPresets?: any[] } }>();
  let video = $derived(data.video);
  let likesCount = $state(0);
  let isLiked = $state(false);

  $effect(() => {
    likesCount = video.likesCount || 0;
    isLiked = Boolean(video.isLiked);
  });

  let reusing = $state(false);
  let actionError = $state('');
  const reusable = $derived(canReuseVideo(video));

  async function reuseImage() {
    reusing = true;
    actionError = '';
    try {
      const res = await reuseVideoEntry(video);
      if (res.ok) {
        await goto(`/new/review/${res.id}`);
      } else {
        actionError = $_('videoDetail.reuseImageError') + ': ' + res.error;
      }
    } catch (err) {
      actionError = $_('videoDetail.reuseImageError') + ': ' + String(err);
    } finally {
      reusing = false;
    }
  }

  async function toggleLike() {
    try {
      const res = await fetch(`/api/video/${video.id}/like`, {
        method: 'POST'
      });

      if (res.ok) {
        const result = await res.json();
        likesCount = result.likesCount;
        isLiked = result.isLiked;
      }
    } catch (err) {
      console.error('Failed to toggle like:', err);
    }
  }
  const authorName = $derived(data.author?.username ?? $_('videoDetail.unknownAuthor'));

  function buildGalleryUrl(id?: string) {
    if (typeof window === 'undefined') return id ? `/gallery/${id}` : '/gallery';

    const params = new URLSearchParams(window.location.search);
    const sort = params.get('sort');
    const page = params.get('page');
    const filter = params.get('filter');

    const galleryParams = new URLSearchParams();
    if (sort) galleryParams.set('sort', sort);
    if (page) galleryParams.set('page', page);
    if (filter) galleryParams.set('filter', filter);

    const base = id ? `/gallery/${id}` : '/gallery';
    return galleryParams.toString() ? `${base}?${galleryParams.toString()}` : base;
  }
</script>

<div class="max-w-5xl mx-auto">
  <div class="flex justify-between items-center mb-8">
    <div>
      <a href={buildGalleryUrl()} class="btn btn-ghost btn-sm mb-2">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        {$_('videoDetail.backToGallery')}
      </a>
    </div>
    {#if video.status === 'completed' && video.final_video_url}
      <a
        href="/gallery?mode=short&from={video.id}"
        class="btn btn-sm btn-outline gap-2"
        aria-label={$_('gallery.short.startHere')}
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {$_('gallery.short.startHere')}
      </a>
    {/if}
  </div>

  {#if actionError}
    <div role="alert" class="alert alert-error mb-6">
      <span>{actionError}</span>
      <button class="btn btn-ghost btn-xs" onclick={() => (actionError = '')}>✕</button>
    </div>
  {/if}

  <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
    <!-- Video Player -->
    <div class="lg:col-span-2 space-y-4">
      <VideoMediaViewer {video} />

      <!-- Actions -->
      {#if video.status === 'completed' && video.final_video_url}
        <div class="card bg-base-100 shadow-xl">
          <div class="card-body">
            <h2 class="card-title">{$_('videoDetail.actions')}</h2>
            <div class="card-actions justify-start flex-wrap gap-2">
              <button
                class="btn gap-2"
                class:btn-error={isLiked}
                class:btn-outline={!isLiked}
                onclick={toggleLike}
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill={isLiked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
                {isLiked ? $_('videoDetail.unlike') : $_('videoDetail.like')} ({likesCount})
              </button>

              <DownloadDropdown videoId={video.id} videoUrl={video.final_video_url} />

              {#if reusable && data.user}
                <button
                  class="btn btn-secondary btn-outline gap-2"
                  onclick={reuseImage}
                  disabled={reusing}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  {reusing ? $_('videoDetail.reusingImage') : $_('videoDetail.reuseImage')}
                </button>
              {/if}
            </div>
          </div>
        </div>
      {/if}
    </div>

    <!-- Info Panel -->
    <div class="space-y-6">
      <!-- Prompt -->
      <div class="card bg-base-100 shadow-xl">
        <div class="card-body">
          <h2 class="card-title">{$_('videoDetail.prompt')}</h2>
          <p class="text-sm">{video.prompt || $_('videoDetail.noPrompt')}</p>
          {#if video.additional_options?.prompt_relay_mode && Array.isArray(video.additional_options?.prompt_relay_segments) && video.additional_options.prompt_relay_segments.length > 0}
            <p class="text-xs opacity-50 mb-2">{$_('videoDetail.relaySegments')}</p>
            <ol class="space-y-1 list-none">
              {#each video.additional_options.prompt_relay_segments as seg, i}
                <li class="text-sm flex gap-2">
                  <span class="opacity-40 font-mono shrink-0">{i + 1}.</span>
                  <span>{seg.prompt || $_('videoDetail.noPrompt')}</span>
                </li>
              {/each}
            </ol>
          {/if}
        </div>
      </div>

      <!-- Tags -->
      {#if video.tags && video.tags.length > 0}
        <div class="card bg-base-100 shadow-xl">
          <div class="card-body">
            <h2 class="card-title">{$_('videoDetail.tags')}</h2>
            <div class="flex flex-wrap gap-2">
              {#each video.tags as tag}
                <div class="badge badge-primary">{tag}</div>
              {/each}
            </div>
          </div>
        </div>
      {/if}

      <!-- Metadata -->
      <div class="card bg-base-100 shadow-xl">
        <div class="card-body">
          <h2 class="card-title">{$_('videoDetail.info')}</h2>
          <VideoMetadata
            video={video}
            workflow={data.workflow}
            loraPresets={data.loraPresets}
            showAuthor={true}
            authorName={authorName}
          />
        </div>
      </div>
    </div>
  </div>

  <!-- More Videos -->
  {#if data.relatedVideos && data.relatedVideos.length > 0}
    <div class="mt-12">
      <h2 class="text-2xl font-bold mb-6">{$_('videoDetail.moreVideos')}</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {#each data.relatedVideos as v}
          <a href={buildGalleryUrl(v.id)} class="card bg-base-100 shadow-xl hover:shadow-2xl transition-shadow cursor-pointer">
            <figure class="aspect-video bg-base-200">
              {#if v.original_image_url}
                <img src={v.original_image_url} alt={v.prompt || $_('gallery.untitled')} class="w-full h-full object-cover" />
              {:else}
                <div class="w-full h-full flex items-center justify-center text-xs opacity-50 p-3 text-center">
                  {$_('gallery.aiGenerated')}
                </div>
              {/if}
            </figure>
            <div class="card-body p-4">
              <h3 class="card-title text-sm line-clamp-2">
                {v.prompt || $_('gallery.untitled')}
              </h3>
              <div class="flex items-center justify-between mt-2">
                <div class="flex items-center gap-1 text-xs opacity-60">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <span>{$_('gallery.aiGenerated')}</span>
                </div>
                {#if v.likes && v.likes.length > 0}
                  <div class="flex items-center gap-1 text-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                    </svg>
                    <span>{v.likes.length}</span>
                  </div>
                {/if}
              </div>
            </div>
          </a>
        {/each}
      </div>
    </div>
  {/if}
</div>
