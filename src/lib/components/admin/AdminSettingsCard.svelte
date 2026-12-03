<script lang="ts">
  import { _ } from 'svelte-i18n';
  import { getTokenStatus } from '$lib/jwt';
  import AdminRolesCard from './AdminRolesCard.svelte';

  interface Props {
    settings: any;
    saving?: boolean;
    onSave: () => void;
    onOpenSponsors: () => void;
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let {
    settings = $bindable(),
    saving = false,
    onSave,
    onOpenSponsors,
    showNotification,
  }: Props = $props();

  const tokenStatus = $derived(getTokenStatus(settings.sponsorApiToken));
</script>

<div class="card bg-base-200 shadow-xl mb-6">
  <div class="card-body">
    <h2 class="card-title text-2xl mb-4">{$_('admin.settings.title')}</h2>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="form-control">
        <label class="label cursor-pointer" for="registration-enabled">
          <span class="label-text text-lg">{$_('admin.settings.enableRegistration')}</span>
          <input id="registration-enabled" type="checkbox" bind:checked={settings.registrationEnabled} class="toggle toggle-primary" />
        </label>
      </div>
      <div class="form-control">
        <label class="label" for="registration-passcode">
          <span class="label-text">{$_('admin.settings.registrationPasscode')}</span>
          <span class="label-text-alt text-xs opacity-70">{$_('admin.settings.registrationPasscodeHelp')}</span>
        </label>
        <input id="registration-passcode" type="text" bind:value={settings.registrationPasscode} class="input input-bordered" placeholder={$_('admin.settings.registrationPasscodePlaceholder')} />
      </div>
    </div>

    <AdminRolesCard bind:settings {showNotification} />

    <div class="divider">System Settings</div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="form-control">
        <label class="label" for="free-user-queue-limit">
          <span class="label-text">Free User Queue Limit</span>
          <span class="label-text-alt text-xs opacity-70">Max concurrent jobs for free users</span>
        </label>
        <input id="free-user-queue-limit" type="number" bind:value={settings.freeUserQueueLimit} class="input input-bordered" min="1" />
      </div>

      <div class="form-control">
        <label class="label" for="paid-user-queue-limit">
          <span class="label-text">Paid User Queue Limit</span>
          <span class="label-text-alt text-xs opacity-70">Max concurrent jobs for paid users</span>
        </label>
        <input id="paid-user-queue-limit" type="number" bind:value={settings.paidUserQueueLimit} class="input input-bordered" min="1" />
      </div>

      <div class="form-control">
        <label class="label" for="max-queue">
          <span class="label-text">Max Queue Threshold</span>
          <span class="label-text-alt text-xs opacity-70">Max RunPod queue size before rejecting</span>
        </label>
        <input id="max-queue" type="number" bind:value={settings.maxQueueThreshold} class="input input-bordered" min="100" />
      </div>

      <div class="form-control">
        <label class="label cursor-pointer" for="local-queue-enabled">
          <span class="label-text">Enable Local Queue</span>
          <input
            id="local-queue-enabled"
            type="checkbox"
            checked={settings.localQueueThreshold > 0}
            onchange={(e) => settings.localQueueThreshold = (e.target as HTMLInputElement).checked ? 10 : 0}
            class="toggle toggle-primary"
          />
        </label>
        <p class="text-xs opacity-70 px-1">When disabled, all jobs go directly to RunPod</p>
      </div>

      <div class="form-control">
        <label class="label" for="local-queue-migration-threshold">
          <span class="label-text">Local Queue Migration Threshold</span>
          <span class="label-text-alt text-xs opacity-70">Migrate to RunPod when local queue exceeds this</span>
        </label>
        <input id="local-queue-migration-threshold" type="number" bind:value={settings.localQueueMigrationThreshold} class="input input-bordered" min="1" />
      </div>

      <div class="form-control">
        <label class="label" for="free-user-wait-threshold">
          <span class="label-text">Free User Wait Threshold (minutes)</span>
          <span class="label-text-alt text-xs opacity-70">How long free users wait before RunPod migration</span>
        </label>
        <input id="free-user-wait-threshold" type="number" bind:value={settings.freeUserWaitThresholdMinutes} class="input input-bordered" min="1" />
      </div>
    </div>

    <p class="text-xs opacity-60 mt-3">Smart queue management: All jobs enter local queue first. Paid users and free users who waited 30+ minutes are migrated to RunPod when local queue is full.</p>

    <div class="divider">Sponsor API Configuration</div>

    <div class="flex justify-between items-center mb-4">
      <p class="text-sm opacity-70">Configure sponsor API and view all registered sponsors</p>
      <button class="btn btn-sm btn-outline" onclick={onOpenSponsors}>
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
        View Sponsors
      </button>
    </div>

    <div class="grid grid-cols-1 gap-4">
      <div class="form-control">
        <label class="label" for="sponsor-api-url">
          <span class="label-text">Sponsor API URL</span>
          <span class="label-text-alt text-xs opacity-70">GmCrawler endpoint (e.g., http://localhost:3999)</span>
        </label>
        <input id="sponsor-api-url" type="text" bind:value={settings.sponsorApiUrl} class="input input-bordered" placeholder="http://localhost:3999" />
      </div>

      <div class="form-control">
        <label class="label" for="sponsor-api-token">
          <span class="label-text">Sponsor API Token</span>
          <span class="label-text-alt text-xs opacity-70">Bearer token for authentication</span>
        </label>
        <input id="sponsor-api-token" type="password" bind:value={settings.sponsorApiToken} class="input input-bordered" placeholder="Enter auth token" />

        {#if settings.sponsorApiToken && tokenStatus.message}
          <div class="alert alert-sm mt-2"
               class:alert-error={tokenStatus.severity === 'error'}
               class:alert-warning={tokenStatus.severity === 'warning'}
               class:alert-info={tokenStatus.severity === 'info'}>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" class="stroke-current shrink-0 w-5 h-5">
              {#if tokenStatus.severity === 'error'}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
              {:else if tokenStatus.severity === 'warning'}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              {:else}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              {/if}
            </svg>
            <span class="text-sm">{tokenStatus.message}</span>
          </div>
        {/if}
      </div>

      <div class="form-control">
        <label class="label" for="device-id">
          <span class="label-text">Device ID</span>
          <span class="label-text-alt text-xs opacity-70">Unique identifier for device (sent as query param)</span>
        </label>
        <input id="device-id" type="text" bind:value={settings.deviceId} class="input input-bordered" placeholder="123456" />
      </div>
    </div>

    <p class="text-xs opacity-60 mt-3">Used for sponsor claim validation and daily revalidation. Environment variables will be used as fallback if not set.</p>

    <div class="card-actions justify-end mt-4">
      <button class="btn btn-primary" onclick={onSave} disabled={saving}>
        {saving ? $_('admin.settings.saving') : $_('admin.settings.save')}
      </button>
    </div>
  </div>
</div>
