<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import { _ } from 'svelte-i18n';
  import { createStatusTranslations, getTranslatedStatus } from '$lib/videoStatus';
  import { canReuseVideo, reuseVideoEntry } from '$lib/reuseVideo';
  import VideoMetadata from '$lib/components/VideoMetadata.svelte';
  import VideoMediaViewer from '$lib/components/VideoMediaViewer.svelte';
  import DownloadDropdown from '$lib/components/DownloadDropdown.svelte';

  let { data } = $props<{ data: { video: any; user: any; workflow?: any | null; loraPresets?: any[] } }>();
  let video = $derived(data.video);
  let isPublished = $state(false);
  let likesCount = $state(0);
  let isLiked = $state(false);

  $effect(() => {
    isPublished = Boolean(video.is_published);
    likesCount = video.likesCount || 0;
    isLiked = Boolean(video.isLiked);
  });

  let publishing = $state(false);
  let reusing = $state(false);
  let actionError = $state('');

  const statusMap = $derived(createStatusTranslations((key) => $_(key)));
  const translatedStatus = $derived(getTranslatedStatus(video.status, statusMap));
  const reusable = $derived(canReuseVideo(video));

  async function togglePublish() {
    publishing = true;
    actionError = '';
    const nextPublished = !isPublished;
    try {
      const res = await fetch('/api/video/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: video.id,
          is_published: nextPublished
        })
      });

      if (res.ok) {
        isPublished = nextPublished;
      } else {
        actionError = $_('videoDetail.publishUpdateError');
      }
    } catch (err) {
      actionError = $_('videoDetail.publishUpdateError') + ': ' + String(err);
    } finally {
      publishing = false;
    }
  }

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

  async function deleteVideo() {
    if (!confirm($_('videoDetail.deleteConfirm'))) {
      return;
    }
    actionError = '';
    try {
      const res = await fetch(`/api/video/${video.id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        await goto('/videos');
      } else {
        actionError = $_('videoDetail.deleteError');
      }
    } catch (err) {
      actionError = $_('videoDetail.deleteError') + ': ' + String(err);
    }
  }

  function goBack() {
    const returnTo = $page.url.searchParams.get('returnTo');
    if (returnTo) {
      goto(returnTo);
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      goto('/videos');
    }
  }
</script>

<div class="max-w-5xl mx-auto">
  <div class="flex justify-between items-center mb-8">
    <div>
      <button onclick={goBack} class="btn btn-ghost btn-sm mb-2">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        {$_('videoDetail.backToMyVideos')}
      </button>
      <h1 class="text-4xl font-bold">{$_('videoDetail.title')}</h1>
    </div>
    <div
      class="badge badge-lg"
      class:badge-success={video.status === 'completed'}
      class:badge-warning={video.status === 'processing' || video.status === 'in_queue'}
      class:badge-info={video.status === 'uploaded'}
      class:badge-error={video.status === 'failed'}
      class:badge-neutral={video.status === 'deleted'}
    >
      {translatedStatus}
    </div>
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

      <!-- Actions -->
      <div class="card bg-base-100 shadow-xl">
        <div class="card-body">
          <h2 class="card-title">{$_('videoDetail.actions')}</h2>

          {#if video.status === 'completed'}
            <div class="form-control">
              <label class="label cursor-pointer">
                <span class="label-text">{$_('videoDetail.publish')}</span>
                <input
                  type="checkbox"
                  class="toggle toggle-primary"
                  checked={isPublished}
                  onchange={togglePublish}
                  disabled={publishing || (video.is_nsfw && video.is_photo_realistic)}
                />
              </label>
              {#if video.is_nsfw && video.is_photo_realistic}
                <p class="text-xs text-error mt-1">{$_('videoDetail.nsfw')}</p>
              {/if}
            </div>

            {#if isPublished}
              <a href="/gallery/{video.id}" class="btn btn-ghost">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                {$_('gallery.title')}
              </a>
            {/if}

            <div class="divider"></div>

            <button
              class="btn"
              class:btn-error={isLiked}
              class:btn-outline={!isLiked}
              onclick={toggleLike}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill={isLiked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
              {isLiked ? $_('videoDetail.unlike') : $_('videoDetail.like')} ({likesCount})
            </button>

            <div class="divider"></div>

            <!-- Download split-button dropdown -->
            <DownloadDropdown videoId={video.id} videoUrl={video.final_video_url} fullWidth />
          {/if}

          <div class="divider"></div>

          <!-- Reuse Button -->
          {#if reusable}
            <button
              class="btn btn-secondary btn-outline"
              onclick={reuseImage}
              disabled={reusing}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {reusing ? $_('videoDetail.reusingImage') : $_('videoDetail.reuseImage')}
            </button>
          {/if}

          {#if video.status === 'completed'}
            <div class="divider"></div>
          {/if}

          <button class="btn btn-error btn-outline" onclick={deleteVideo}>
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {$_('common.delete')}
          </button>
        </div>
      </div>

      <!-- Metadata -->
      <div class="card bg-base-100 shadow-xl">
        <div class="card-body">
          <h2 class="card-title">{$_('videoDetail.info')}</h2>
          <VideoMetadata
            video={video}
            workflow={data.workflow}
            loraPresets={data.loraPresets}
          />
        </div>
      </div>
    </div>
  </div>
</div>
