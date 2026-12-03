<script lang="ts">
  import { onMount, onDestroy, untrack } from 'svelte';
  import type { PageData } from './$types';
  import { _ } from 'svelte-i18n';
  import { sanitizeLoraPresets, cleanRuleSets } from '$lib/components/admin/adminHelpers';
  import AdminSettingsCard from '$lib/components/admin/AdminSettingsCard.svelte';
  import AdminWorkflowsCard from '$lib/components/admin/AdminWorkflowsCard.svelte';
  import AdminLoraCard from '$lib/components/admin/AdminLoraCard.svelte';
  import AdminQueueCard from '$lib/components/admin/AdminQueueCard.svelte';
  import AdminUsersCard from '$lib/components/admin/AdminUsersCard.svelte';
  import AdminSponsorsModal from '$lib/components/admin/AdminSponsorsModal.svelte';
  import AdminTemplatePeekModal from '$lib/components/admin/AdminTemplatePeekModal.svelte';

  let { data } = $props<{ data: PageData }>();

  function normalizeSettings(raw: any) {
    return {
      ...(raw || {}),
      loraPresets: raw?.loraPresets ?? [],
      quotaPerDay: raw?.quotaPerDay ?? { 'gmgard-user': 5 },
    };
  }

  let lastDataSettings = untrack(() => data.settings);
  let settings = $state<any>(normalizeSettings(lastDataSettings));
  let users = $state<any[]>(untrack(() => data.users || []));
  let workflows = $state<any[]>(untrack(() => data.workflows || []));

  const userPage = $derived(data.userPage || 1);
  const userTotalPages = $derived(data.userTotalPages || 1);
  const userTotal = $derived(data.userTotal || 0);
  const userSearch = $derived(data.userSearch || '');

  let queueStatus = $state<any>(null);
  let saving = $state(false);
  let loadingQueue = $state(false);

  // Bulk LoRA modal state shared between AdminLoraCard ("Add group...") and AdminWorkflowsCard
  let showLoraBulkModal = $state(false);
  let bulkSelectedLoraIds = $state<string[]>([]);
  let bulkTargetWorkflowIds = $state<string[]>([]);
  let bulkAction = $state<'add' | 'remove' | 'set'>('add');

  // Sponsors modal state
  let showSponsorsModal = $state(false);

  // Template peek modal state
  let showPeekModal = $state(false);
  let peekLoading = $state(false);
  let peekError = $state('');
  let peekPath = $state('');
  let peekResult = $state<any>(null);
  let peekWorkflow = $state<any>(null);

  // LoRA sets & quota rule sets (snapshot sent on saveSettings)
  let loraSetsEdit = $state<Record<string, string[]>>({});
  let quotaRuleSetsEdit = $state<Record<string, any[]>>({});

  function seedSets(src: any) {
    loraSetsEdit = JSON.parse(JSON.stringify(src?.loraSets ?? {}));
    quotaRuleSetsEdit = JSON.parse(JSON.stringify(src?.quotaRuleSets ?? {}));
  }
  seedSets(lastDataSettings);

  const loraSetNames = $derived.by(() => Object.keys(loraSetsEdit).sort());
  const quotaRuleSetNames = $derived.by(() => Object.keys(quotaRuleSetsEdit).sort());

  const allLoraTags = $derived.by(() => {
    const set = new Set<string>();
    (settings.loraPresets || []).forEach((p: any) =>
      (p.tags || []).forEach((t: string) => set.add(t)),
    );
    return Array.from(set).sort();
  });

  const allLoraGroups = $derived.by(() => {
    const set = new Set<string>();
    (settings.loraPresets || []).forEach((p: any) => {
      if (p.presetGroup) set.add(p.presetGroup);
    });
    return Array.from(set).sort();
  });

  const availableRoleNames = $derived((settings.roles ?? []).map((r: any) => r.name));

  // Toast notification system
  let toastMessage = $state('');
  let toastType = $state<'success' | 'error' | 'info'>('info');
  let showToast = $state(false);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function showNotification(message: string, type: 'success' | 'error' | 'info' = 'info') {
    toastMessage = message;
    toastType = type;
    showToast = true;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      showToast = false;
      toastTimer = undefined;
    }, 3000);
  }

  onDestroy(() => {
    if (toastTimer) clearTimeout(toastTimer);
  });

  async function saveSettings() {
    saving = true;
    try {
      const payload = {
        ...settings,
        loraPresets: sanitizeLoraPresets(settings.loraPresets),
        loraSets: $state.snapshot(loraSetsEdit),
        quotaRuleSets: cleanRuleSets($state.snapshot(quotaRuleSetsEdit) as Record<string, any[]>),
      };
      const response = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        showNotification($_('admin.settings.saved'), 'success');
        const newSettings = await response.json();
        settings = {
          ...newSettings,
          loraPresets: sanitizeLoraPresets(newSettings.loraPresets),
        };
        seedSets(newSettings);
      } else {
        const error = await response.json();
        showNotification(
          $_('admin.settings.error', { values: { error: error.error || 'Failed to save settings' } }),
          'error',
        );
      }
    } catch (err) {
      showNotification($_('admin.settings.error', { values: { error: String(err) } }), 'error');
    } finally {
      saving = false;
    }
  }

  async function loadQueueStatus() {
    loadingQueue = true;
    try {
      const response = await fetch('/api/admin/queue-status');
      if (response.ok) {
        queueStatus = await response.json();
      }
    } catch (err) {
      console.error('Failed to load queue status:', err);
    } finally {
      loadingQueue = false;
    }
  }

  async function peekTemplate(templatePath: string, workflow?: any) {
    const path = (templatePath || '').trim();
    if (!path) {
      showNotification('Template path is empty', 'error');
      return;
    }
    peekPath = path;
    peekWorkflow = workflow || null;
    peekResult = null;
    peekError = '';
    showPeekModal = true;
    peekLoading = true;
    try {
      const res = await fetch('/api/admin/template-peek', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templatePath: path }),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        peekError = resData?.error || `HTTP ${res.status}`;
      } else {
        peekResult = resData;
      }
    } catch (err) {
      peekError = String(err);
    } finally {
      peekLoading = false;
    }
  }

  function closePeekModal() {
    showPeekModal = false;
    peekResult = null;
    peekError = '';
    peekPath = '';
    peekWorkflow = null;
  }

  function openBulkWithLoras(loraIds: string[]) {
    bulkSelectedLoraIds = loraIds;
    bulkTargetWorkflowIds = workflows.map((w: any) => w.id);
    bulkAction = 'add';
    showLoraBulkModal = true;
  }

  $effect(() => {
    workflows = data.workflows || [];
  });

  $effect(() => {
    users = data.users || [];
  });

  $effect(() => {
    if (data.settings !== lastDataSettings) {
      lastDataSettings = data.settings;
      untrack(() => {
        settings = normalizeSettings(data.settings);
        seedSets(data.settings);
      });
    }
  });

  onMount(() => {
    loadQueueStatus();
  });
</script>

<div class="max-w-6xl mx-auto">
  <h1 class="text-3xl font-bold mb-6">{$_('admin.title')}</h1>

  {#if showToast}
    <div class="toast toast-top toast-end z-[9999]">
      <div class="alert" class:alert-success={toastType === 'success'} class:alert-error={toastType === 'error'} class:alert-info={toastType === 'info'}>
        <span>{toastMessage}</span>
      </div>
    </div>
  {/if}

  <!-- Video Management -->
  <div class="card bg-base-200 shadow-xl mb-6">
    <div class="card-body">
      <h2 class="card-title text-2xl mb-4">Video Management</h2>
      <div class="space-y-4">
        <p class="text-sm opacity-70">Review and manage all user videos</p>
        <a href="/admin/videos" class="btn btn-primary">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          Manage All Videos
        </a>
      </div>
    </div>
  </div>

  <AdminSettingsCard
    bind:settings
    {saving}
    onSave={saveSettings}
    onOpenSponsors={() => (showSponsorsModal = true)}
    {showNotification}
  />

  <AdminWorkflowsCard
    bind:workflows
    loraPresets={settings.loraPresets || []}
    {loraSetNames}
    {loraSetsEdit}
    {quotaRuleSetNames}
    {quotaRuleSetsEdit}
    {allLoraGroups}
    {allLoraTags}
    {peekLoading}
    bind:showLoraBulkModal
    bind:bulkSelectedLoraIds
    bind:bulkTargetWorkflowIds
    bind:bulkAction
    onPeekTemplate={peekTemplate}
    {showNotification}
  />

  <AdminLoraCard
    bind:settings
    bind:loraSetsEdit
    {loraSetNames}
    bind:quotaRuleSetsEdit
    {quotaRuleSetNames}
    {workflows}
    {allLoraGroups}
    {saving}
    onSave={saveSettings}
    onOpenBulkWithLoras={openBulkWithLoras}
    {showNotification}
  />

  <AdminQueueCard
    {queueStatus}
    localQueueMigrationThreshold={settings.localQueueMigrationThreshold}
    {loadingQueue}
    onRefresh={loadQueueStatus}
  />

  <AdminUsersCard
    bind:users
    {userPage}
    {userTotalPages}
    {userTotal}
    {userSearch}
    {availableRoleNames}
    {showNotification}
  />
</div>

<AdminSponsorsModal
  show={showSponsorsModal}
  onClose={() => (showSponsorsModal = false)}
  {showNotification}
/>

<AdminTemplatePeekModal
  show={showPeekModal}
  loading={peekLoading}
  error={peekError}
  path={peekPath}
  result={peekResult}
  workflow={peekWorkflow}
  onClose={closePeekModal}
/>
