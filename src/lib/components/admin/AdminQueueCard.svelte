<script lang="ts">
  import { _ } from 'svelte-i18n';

  interface Props {
    queueStatus: any;
    localQueueMigrationThreshold?: number;
    loadingQueue?: boolean;
    onRefresh: () => void;
  }

  let {
    queueStatus,
    localQueueMigrationThreshold = 5,
    loadingQueue = false,
    onRefresh,
  }: Props = $props();
</script>

<div class="card bg-base-200 shadow-xl mb-6">
  <div class="card-body">
    <h2 class="card-title text-2xl mb-4">{$_('admin.queue.title')}</h2>

    {#if loadingQueue}
      <div class="flex justify-center">
        <span class="loading loading-spinner loading-lg"></span>
      </div>
    {:else if queueStatus}
      {#if queueStatus.localQueue}
        <div class="mb-6">
          <h3 class="text-lg font-semibold mb-3">Local Queue Status</h3>

          <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">In Queue</div>
              <div class="stat-value text-warning">{queueStatus.localQueue.inQueue || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Processing</div>
              <div class="stat-value text-info">{queueStatus.localQueue.processing || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Completed</div>
              <div class="stat-value text-success">{queueStatus.localQueue.completed || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Failed</div>
              <div class="stat-value text-error">{queueStatus.localQueue.failed || 0}</div>
            </div>
          </div>

          <div class="mt-4">
            <div class="alert" class:alert-success={queueStatus.localQueue.enabled} class:alert-warning={!queueStatus.localQueue.enabled}>
              <span>
                {queueStatus.localQueue.enabled ? '✓ Local queue enabled' : '⚠ Local queue disabled - all jobs route to RunPod'}
                {#if queueStatus.localQueue.enabled}
                  <br /><small>Migration threshold: {localQueueMigrationThreshold || 5} jobs</small>
                {/if}
              </span>
            </div>
          </div>
        </div>
      {/if}

      <div class="mb-6">
        <h3 class="text-lg font-semibold mb-3">RunPod Job Statistics</h3>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div class="stat bg-base-100 rounded-box p-4">
            <div class="stat-title">In Queue</div>
            <div class="stat-value text-warning">{queueStatus.stats?.inQueue || 0}</div>
          </div>

          <div class="stat bg-base-100 rounded-box p-4">
            <div class="stat-title">Processing</div>
            <div class="stat-value text-info">{queueStatus.stats?.inProgress || 0}</div>
          </div>

          <div class="stat bg-base-100 rounded-box p-4">
            <div class="stat-title">Completed</div>
            <div class="stat-value text-success">{queueStatus.stats?.completed || 0}</div>
          </div>

          <div class="stat bg-base-100 rounded-box p-4">
            <div class="stat-title">Failed</div>
            <div class="stat-value text-error">{queueStatus.stats?.failed || 0}</div>
          </div>
        </div>
      </div>

      {#if queueStatus.workers}
        <div class="mb-6">
          <h3 class="text-lg font-semibold mb-3">Worker Status</h3>
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Ready</div>
              <div class="stat-value text-success text-2xl">{queueStatus.workers.ready || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Idle</div>
              <div class="stat-value text-info text-2xl">{queueStatus.workers.idle || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Running</div>
              <div class="stat-value text-primary text-2xl">{queueStatus.workers.running || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Initializing</div>
              <div class="stat-value text-warning text-2xl">{queueStatus.workers.initializing || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Throttled</div>
              <div class="stat-value text-warning text-2xl">{queueStatus.workers.throttled || 0}</div>
            </div>

            <div class="stat bg-base-100 rounded-box p-4">
              <div class="stat-title">Unhealthy</div>
              <div class="stat-value text-error text-2xl">{queueStatus.workers.unhealthy || 0}</div>
            </div>
          </div>
        </div>
      {/if}

      <div class="mt-4">
        <div class="alert" class:alert-success={queueStatus.available} class:alert-warning={!queueStatus.available}>
          <span>
            Status: {queueStatus.available ? '✓ Available' : '⚠ Unavailable'}
            {#if queueStatus.reason}
              <br /><small>{queueStatus.reason}</small>
            {/if}
          </span>
        </div>
      </div>
    {:else}
      <p class="text-base-content/70">RunPod status not available</p>
    {/if}

    <div class="card-actions justify-end mt-4">
      <button class="btn btn-outline" onclick={onRefresh} disabled={loadingQueue}>
        {$_('admin.queue.refresh')}
      </button>
    </div>
  </div>
</div>
