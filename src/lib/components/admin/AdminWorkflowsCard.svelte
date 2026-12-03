<script lang="ts">
  import {
    ENGINE_DEFAULT_CAPABILITIES,
    KNOWN_STEPS,
    KNOWN_RESOLUTIONS,
  } from '$lib/workflowCapabilities';
  import { expandLoraSet, loraLabel, describeRuleSet } from './adminHelpers';

  interface Props {
    workflows: any[];
    loraPresets: any[];
    loraSetNames: string[];
    loraSetsEdit: Record<string, string[]>;
    quotaRuleSetNames: string[];
    quotaRuleSetsEdit: Record<string, any[]>;
    allLoraGroups: string[];
    allLoraTags: string[];
    peekLoading?: boolean;
    showLoraBulkModal?: boolean;
    bulkSelectedLoraIds?: string[];
    bulkTargetWorkflowIds?: string[];
    bulkAction?: 'add' | 'remove' | 'set';
    onPeekTemplate: (templatePath: string, workflow?: any) => void;
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let {
    workflows = $bindable(),
    loraPresets,
    loraSetNames,
    loraSetsEdit,
    quotaRuleSetNames,
    quotaRuleSetsEdit,
    allLoraGroups,
    allLoraTags,
    peekLoading = false,
    showLoraBulkModal = $bindable(false),
    bulkSelectedLoraIds = $bindable([]),
    bulkTargetWorkflowIds = $bindable([]),
    bulkAction = $bindable<'add' | 'remove' | 'set'>('add'),
    onPeekTemplate,
    showNotification,
  }: Props = $props();

  let savingWorkflow = $state(false);
  let showWorkflowModal = $state(false);
  let editingWorkflowId = $state<string | null>(null);
  let workflowName = $state('');
  let workflowDescription = $state('');
  let workflowTemplatePath = $state('');
  let workflowType = $state<'i2v' | 'fl2v' | 'ref2v'>('i2v');
  let workflowIsDefault = $state(false);
  let workflowEngine = $state<'wan' | 'minimax'>('wan');
  let workflowRunOn = $state<'auto' | 'serverless'>('auto');
  let workflowSteps = $state<number[]>([]);
  let workflowResolutions = $state<string[]>([]);
  let workflowDurations = $state<number[]>([]);
  let workflowFreeSteps = $state<number>(4);
  let workflowCompatibleLoras = $state<string[]>([]);
  let workflowTags = $state<string[]>([]);
  let workflowAutoInclude = $state(true);
  let workflowPresetGroup = $state('');
  let workflowQuotaCost = $state(1);
  let workflowQuotaCostRules = $state<any[]>([]);
  let workflowTagInput = $state('');
  let workflowSelectedTagFilter = $state('all');
  let workflowSelectedGroupFilter = $state('all');

  const workflowFreeStepOptions = $derived.by(() => {
    const allowed = workflowSteps.length
      ? workflowSteps
      : [...ENGINE_DEFAULT_CAPABILITIES[workflowEngine].steps];
    return Array.from(new Set([4, ...allowed])).sort((a, b) => a - b);
  });

  function workflowMaxAllowedStep(): number {
    const allowed = workflowSteps.length
      ? workflowSteps
      : [...ENGINE_DEFAULT_CAPABILITIES[workflowEngine].steps];
    return Math.max(...allowed, 4);
  }

  function syncWorkflowFreeSteps() {
    if (workflowFreeSteps > workflowMaxAllowedStep()) workflowFreeSteps = 4;
  }

  function workflowCapabilitiesPayload(): any {
    const p: any = {};
    if (workflowSteps.length) p.steps = workflowSteps;
    if (workflowFreeSteps !== 4) p.freeSteps = workflowFreeSteps;
    const defRes = ENGINE_DEFAULT_CAPABILITIES[workflowEngine].resolutions;
    const sameAsDefault =
      workflowResolutions.length === defRes.length &&
      defRes.every((r) => workflowResolutions.includes(r));
    if (workflowResolutions.length && !sameAsDefault) p.resolutions = workflowResolutions;
    if (workflowDurations.length) p.durations = workflowDurations;
    return p;
  }

  function openWorkflowModal(workflow?: any) {
    if (workflow) {
      editingWorkflowId = workflow.id;
      workflowName = workflow.name;
      workflowDescription = workflow.description || '';
      workflowTemplatePath = workflow.templatePath;
      workflowType = workflow.workflowType || 'i2v';
      workflowIsDefault = workflow.isDefault;
      workflowCompatibleLoras = workflow.compatibleLoraIds || [];
      workflowTags = workflow.tags || [];
      workflowAutoInclude = workflow.autoIncludeNewLoras ?? true;
      workflowPresetGroup = workflow.presetGroup || '';
      workflowQuotaCost =
        typeof workflow.quotaCost === 'number' && workflow.quotaCost >= 1
          ? workflow.quotaCost
          : 1;
      workflowQuotaCostRules = (workflow.quotaCostRules || []).map((r: any) =>
        typeof r === 'string' ? r : { ...r, when: { ...(r.when || {}) } },
      );
      workflowEngine = workflow.engine === 'minimax' ? 'minimax' : 'wan';
      workflowRunOn = workflow.runOn === 'serverless' ? 'serverless' : 'auto';
      const def = ENGINE_DEFAULT_CAPABILITIES[workflowEngine];
      const caps = workflow.capabilities || {};
      workflowSteps = caps.steps?.length ? caps.steps : [...def.steps];
      workflowFreeSteps =
        typeof caps.freeSteps === 'number' ? caps.freeSteps : def.freeSteps;
      workflowResolutions = caps.resolutions?.length
        ? [...caps.resolutions]
        : [...def.resolutions];
      workflowDurations = Array.isArray(caps.durations) ? [...caps.durations] : [];
      syncWorkflowFreeSteps();
    } else {
      editingWorkflowId = null;
      workflowName = '';
      workflowDescription = '';
      workflowTemplatePath = 'data/new_workflow.json.tmpl';
      workflowType = 'i2v';
      workflowIsDefault = false;
      workflowTags = [];
      workflowAutoInclude = true;
      workflowPresetGroup = '';
      workflowQuotaCost = 1;
      workflowQuotaCostRules = [];
      workflowEngine = 'wan';
      workflowRunOn = 'auto';
      workflowSteps = [...ENGINE_DEFAULT_CAPABILITIES.wan.steps];
      workflowFreeSteps = ENGINE_DEFAULT_CAPABILITIES.wan.freeSteps;
      workflowResolutions = [...ENGINE_DEFAULT_CAPABILITIES.wan.resolutions];
      workflowDurations = [];
      workflowCompatibleLoras = loraPresets
        .filter((p: any) => p.autoAddToWorkflows)
        .map((p: any) => p.id);
    }
    workflowTagInput = '';
    workflowSelectedTagFilter = 'all';
    workflowSelectedGroupFilter = 'all';
    showWorkflowModal = true;
  }

  function closeWorkflowModal() {
    showWorkflowModal = false;
    editingWorkflowId = null;
    workflowName = '';
    workflowDescription = '';
    workflowTemplatePath = '';
    workflowType = 'i2v';
    workflowIsDefault = false;
    workflowEngine = 'wan';
    workflowRunOn = 'auto';
    workflowSteps = [];
    workflowFreeSteps = 4;
    workflowResolutions = [];
    workflowDurations = [];
    workflowCompatibleLoras = [];
    workflowTags = [];
    workflowAutoInclude = true;
    workflowPresetGroup = '';
    workflowQuotaCost = 1;
    workflowQuotaCostRules = [];
    workflowTagInput = '';
  }

  function onWorkflowEngineChange() {
    if (!editingWorkflowId) {
      const def = ENGINE_DEFAULT_CAPABILITIES[workflowEngine];
      workflowSteps = [...def.steps];
      workflowFreeSteps = def.freeSteps;
      workflowResolutions = [...def.resolutions];
      workflowDurations = [];
    }
  }

  function resetCapabilitiesToDefaults() {
    const def = ENGINE_DEFAULT_CAPABILITIES[workflowEngine];
    workflowSteps = [...def.steps];
    workflowFreeSteps = def.freeSteps;
    workflowResolutions = [...def.resolutions];
    workflowDurations = [];
  }

  function toggleResolution(value: string) {
    const next = workflowResolutions.includes(value)
      ? workflowResolutions.filter((x) => x !== value)
      : [...workflowResolutions, value];
    workflowResolutions = KNOWN_RESOLUTIONS.filter((r) => next.includes(r));
  }

  function toggleNumberIn(list: number[], value: number, set: (v: number[]) => void) {
    set(
      list.includes(value)
        ? list.filter((x) => x !== value)
        : [...list, value].sort((a, b) => a - b),
    );
  }

  function setWorkflowSteps(v: number[]) {
    workflowSteps = v;
    syncWorkflowFreeSteps();
  }

  function toggleWorkflowSet(name: string) {
    const ref = `set:${name}`;
    workflowCompatibleLoras = workflowCompatibleLoras.includes(ref)
      ? workflowCompatibleLoras.filter((id) => id !== ref)
      : [...workflowCompatibleLoras, ref];
  }

  function toggleWorkflowRuleSet(name: string) {
    const ref = `ruleset:${name}`;
    workflowQuotaCostRules = (workflowQuotaCostRules as any[]).includes(ref)
      ? workflowQuotaCostRules.filter((r: any) => r !== ref)
      : [...workflowQuotaCostRules, ref as any];
  }

  function removeWorkflowRuleRef(ref: string) {
    workflowQuotaCostRules = workflowQuotaCostRules.filter((r: any) => r !== ref);
  }

  function clearInlineRules() {
    workflowQuotaCostRules = workflowQuotaCostRules.filter(
      (r: any) => typeof r === 'string',
    );
  }

  function addWorkflowTag(tag: string) {
    if (!tag.trim()) return;
    const t = tag.toLowerCase().trim();
    if (!workflowTags.includes(t)) workflowTags = [...workflowTags, t];
    workflowTagInput = '';
  }

  function removeWorkflowTag(tag: string) {
    workflowTags = workflowTags.filter((t) => t !== tag);
  }

  function suggestAndApplyLoras() {
    const suggested = loraPresets
      .filter((p: any) => {
        if (p.autoAddToWorkflows) return true;
        if (workflowPresetGroup && p.presetGroup) {
          if (p.presetGroup.toLowerCase() !== workflowPresetGroup.toLowerCase()) return false;
          if (workflowTags.length && Array.isArray(p.tags) && p.tags.length) {
            return p.tags.some((tg: string) => workflowTags.includes(tg.toLowerCase()));
          }
          return true;
        }
        if (workflowTags.length && Array.isArray(p.tags)) {
          return p.tags.some((tg: string) => workflowTags.includes(tg.toLowerCase()));
        }
        return false;
      })
      .map((p: any) => p.id);
    workflowCompatibleLoras = [...new Set([...workflowCompatibleLoras, ...suggested])];
    showNotification(
      suggested.length
        ? `Auto-selected ${suggested.length} LoRAs by group "${workflowPresetGroup || 'tags'}"`
        : 'No matching LoRAs for current group/tags',
      'info',
    );
  }

  function bulkSelectLorasByFilter() {
    let filtered = loraPresets as any[];
    if (workflowSelectedTagFilter !== 'all') {
      filtered = filtered.filter((p: any) => (p.tags || []).includes(workflowSelectedTagFilter));
    }
    if (workflowSelectedGroupFilter !== 'all') {
      filtered = filtered.filter((p: any) => p.presetGroup === workflowSelectedGroupFilter);
    }
    const ids = filtered.map((p: any) => p.id);
    if (ids.length) {
      workflowCompatibleLoras = [...new Set([...workflowCompatibleLoras, ...ids])];
    }
  }

  function clearAllLorasInModal() {
    workflowCompatibleLoras = [];
  }

  function selectAllLorasInModal() {
    workflowCompatibleLoras = loraPresets.map((p: any) => p.id);
  }

  function toggleLoraInModal(loraId: string) {
    if (workflowCompatibleLoras.includes(loraId)) {
      workflowCompatibleLoras = workflowCompatibleLoras.filter((id) => id !== loraId);
    } else {
      workflowCompatibleLoras = [...workflowCompatibleLoras, loraId];
    }
  }

  async function saveWorkflow() {
    if (!workflowName.trim() || !workflowTemplatePath.trim()) {
      showNotification('Workflow name and template path are required', 'error');
      return;
    }

    const validIds = new Set(loraPresets.map((p: any) => p.id));
    const purgedIds = workflowCompatibleLoras.filter(
      (id: string) => !id.startsWith('set:') && !validIds.has(id),
    );
    if (purgedIds.length) {
      workflowCompatibleLoras = workflowCompatibleLoras.filter(
        (id: string) => id.startsWith('set:') || validIds.has(id),
      );
    }
    const cleanedRules = workflowQuotaCostRules.map((r: any) => {
      const w = r?.when || {};
      const using = Array.isArray(w.usingLoras)
        ? w.usingLoras.filter((id: string) => validIds.has(id))
        : w.usingLoras;
      if (using?.length === w.usingLoras?.length) return r;
      return { ...r, when: { ...w, usingLoras: using } };
    });
    if (JSON.stringify(cleanedRules) !== JSON.stringify(workflowQuotaCostRules)) {
      workflowQuotaCostRules = cleanedRules;
    }
    if (purgedIds.length) {
      showNotification(
        `Auto-removed ${purgedIds.length} orphan LoRA(s): ${purgedIds.slice(0, 3).join(', ')}`,
        'info',
      );
    }

    savingWorkflow = true;
    try {
      const payload = {
        name: workflowName.trim(),
        description: workflowDescription.trim() || undefined,
        templatePath: workflowTemplatePath.trim(),
        workflowType,
        isDefault: workflowIsDefault,
        engine: workflowEngine,
        runOn: workflowRunOn,
        capabilities: workflowCapabilitiesPayload(),
        compatibleLoraIds: workflowCompatibleLoras,
        tags: workflowTags,
        autoIncludeNewLoras: workflowAutoInclude,
        presetGroup: workflowPresetGroup || undefined,
        quotaCost: workflowQuotaCost,
        quotaCostRules: workflowQuotaCostRules,
      };

      if (editingWorkflowId) {
        const response = await fetch(`/api/admin/workflows/${editingWorkflowId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (response.ok) {
          const updated = await response.json();
          workflows = workflows.map((w) => (w.id === editingWorkflowId ? updated : w));
          showNotification('Workflow updated successfully', 'success');
          closeWorkflowModal();
        } else {
          const error = await response.json();
          showNotification(`Failed to update workflow: ${error.error || 'Unknown error'}`, 'error');
        }
      } else {
        const response = await fetch('/api/admin/workflows', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            ...payload,
          }),
        });
        if (response.ok) {
          const created = await response.json();
          workflows = [...workflows, created];
          showNotification('Workflow created successfully', 'success');
          closeWorkflowModal();
        } else {
          const error = await response.json();
          showNotification(`Failed to create workflow: ${error.error || 'Unknown error'}`, 'error');
        }
      }
    } catch (err) {
      showNotification(`Error: ${String(err)}`, 'error');
    } finally {
      savingWorkflow = false;
    }
  }

  async function deleteWorkflow(workflowId: string, name: string) {
    if (!confirm(`Are you sure you want to delete workflow "${name}"?`)) return;
    try {
      const response = await fetch(`/api/admin/workflows/${workflowId}`, { method: 'DELETE' });
      if (response.ok) {
        workflows = workflows.filter((w) => w.id !== workflowId);
        showNotification('Workflow deleted successfully', 'success');
      } else {
        const error = await response.json();
        showNotification(`Failed to delete workflow: ${error.error || 'Unknown error'}`, 'error');
      }
    } catch (err) {
      showNotification(`Error: ${String(err)}`, 'error');
    }
  }

  async function restoreWorkflow(workflowId: string, name: string) {
    try {
      const response = await fetch(`/api/admin/workflows/${workflowId}/restore`, { method: 'POST' });
      if (response.ok) {
        const restored = await response.json();
        workflows = workflows.map((w) => (w.id === workflowId ? restored : w));
        showNotification(`Workflow "${name}" restored successfully`, 'success');
      } else {
        const error = await response.json();
        showNotification(`Failed to restore workflow: ${error.error || 'Unknown error'}`, 'error');
      }
    } catch (err) {
      showNotification(`Error: ${String(err)}`, 'error');
    }
  }

  async function setDefaultWorkflow(workflowId: string) {
    try {
      const response = await fetch(`/api/admin/workflows/${workflowId}/default`, { method: 'POST' });
      if (response.ok) {
        const workflow = workflows.find((w) => w.id === workflowId);
        const type = workflow?.workflowType || 'i2v';
        workflows = workflows.map((w) => ({
          ...w,
          isDefault: w.id === workflowId ? true : w.workflowType === type ? false : w.isDefault,
        }));
        showNotification(`Default ${type.toUpperCase()} workflow updated`, 'success');
      } else {
        const error = await response.json();
        showNotification(`Failed to set default: ${error.error || 'Unknown error'}`, 'error');
      }
    } catch (err) {
      showNotification(`Error: ${String(err)}`, 'error');
    }
  }

  async function bulkUpdateWorkflows() {
    if (!bulkTargetWorkflowIds.length || !bulkSelectedLoraIds.length) {
      showNotification('Select at least one workflow and one LoRA', 'error');
      return;
    }
    savingWorkflow = true;
    try {
      const res = await fetch('/api/admin/workflows/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflowIds: bulkTargetWorkflowIds,
          loraIds: bulkSelectedLoraIds,
          action: bulkAction,
        }),
      });
      if (res.ok) {
        const resData = await res.json();
        if (resData.workflows) {
          const map = new Map(resData.workflows.map((w: any) => [w.id, w]));
          workflows = workflows.map((w: any) => (map.get(w.id) ? map.get(w.id) : w));
        }
        showNotification(`Bulk ${bulkAction} applied to ${bulkTargetWorkflowIds.length} workflows`, 'success');
        showLoraBulkModal = false;
      } else {
        const e = await res.json();
        showNotification(e.error || 'Bulk failed', 'error');
      }
    } catch (err) {
      showNotification(String(err), 'error');
    } finally {
      savingWorkflow = false;
    }
  }
</script>

<div class="card bg-base-200 shadow-xl mb-6">
  <div class="card-body">
    <div class="flex items-center justify-between mb-4">
      <h2 class="card-title text-2xl">Workflows</h2>
      <div class="flex gap-2">
        <button
          class="btn btn-sm btn-outline"
          onclick={() => {
            bulkSelectedLoraIds = [];
            bulkTargetWorkflowIds = workflows.map((w: any) => w.id);
            bulkAction = 'add';
            showLoraBulkModal = true;
          }}
        >
          Bulk Assign
        </button>
        <button class="btn btn-primary btn-sm" onclick={() => openWorkflowModal()}>+ Add</button>
      </div>
    </div>

    {#if workflows && workflows.length > 0}
      <div class="grid grid-cols-1 gap-4">
        {#each workflows as workflow}
          <div class="card bg-base-100 shadow border border-base-300">
            <div class="card-body p-4">
              <div class="flex items-start justify-between gap-4">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="text-lg font-bold">{workflow.name}</h3>
                    <span class="badge badge-sm" class:badge-info={workflow.workflowType === 'i2v'} class:badge-secondary={workflow.workflowType === 'fl2v'} class:badge-accent={workflow.workflowType === 'ref2v'}>
                      {workflow.workflowType?.toUpperCase()}
                    </span>
                    {#if workflow.isDefault}<span class="badge badge-primary badge-sm">Default</span>{/if}
                    {#if (workflow as any).autoIncludeNewLoras}<span class="badge badge-ghost badge-sm" title="Auto includes new matching LoRAs">auto+</span>{/if}
                    <span class="badge badge-warning badge-sm" title="Credits consumed per video">
                      {(workflow as any).quotaCost ?? 1} credit{(workflow as any).quotaCost > 1 ? 's' : ''}/video
                    </span>
                    {#if workflow.isDeleted}<span class="badge badge-error badge-sm">Deleted</span>{/if}
                  </div>
                  {#if workflow.description}<p class="text-sm opacity-70 mt-1">{workflow.description}</p>{/if}
                  <p class="text-xs opacity-50 mt-1 font-mono truncate">{workflow.templatePath}</p>
                  <div class="flex gap-1.5 flex-wrap mt-2">
                    {#each (workflow as any).tags as t}<span class="badge badge-sm badge-outline">{t}</span>{/each}
                    {#if !(workflow as any).tags?.length}<span class="text-xs opacity-40">no tags</span>{/if}
                  </div>
                </div>
                <div class="flex flex-col sm:flex-row gap-2 shrink-0">
                  {#if !workflow.isDefault && !workflow.isDeleted}
                    <button class="btn btn-xs btn-outline" onclick={() => setDefaultWorkflow(workflow.id)}>
                      Set Default {workflow.workflowType?.toUpperCase()}
                    </button>
                  {/if}
                  <button class="btn btn-xs btn-outline" onclick={() => onPeekTemplate(workflow.templatePath, workflow)} disabled={!workflow.templatePath}>Peek</button>
                  {#if !workflow.isDeleted}
                    <button class="btn btn-xs btn-outline" onclick={() => openWorkflowModal(workflow)}>Edit</button>
                  {/if}
                  {#if workflow.isDeleted}
                    <button class="btn btn-xs btn-outline btn-success" onclick={() => restoreWorkflow(workflow.id, workflow.name)}>Restore</button>
                  {:else}
                    <button class="btn btn-xs btn-outline btn-error" onclick={() => deleteWorkflow(workflow.id, workflow.name)} disabled={workflow.isDefault}>Delete</button>
                  {/if}
                </div>
              </div>

              <div class="mt-3">
                <div class="flex items-center gap-2 text-sm">
                  <span class="opacity-70">LoRAs:</span>
                  <span class="badge badge-sm badge-primary">{workflow.compatibleLoraIds?.length || 0} assigned</span>
                  <button class="btn btn-xs btn-ghost" onclick={() => openWorkflowModal(workflow)}>manage</button>
                </div>
                {#if workflow.compatibleLoraIds?.length}
                  <div class="flex flex-wrap gap-1 mt-2">
                    {#each workflow.compatibleLoraIds.slice(0, 8) as lid}
                      {@const p = loraPresets.find((x: any) => x.id === lid)}
                      <span class="badge badge-xs" class:badge-ghost={!p} title={lid}>{p?.label || lid.slice(0, 18)}</span>
                    {/each}
                    {#if workflow.compatibleLoraIds.length > 8}<span class="text-xs opacity-60">+{workflow.compatibleLoraIds.length - 8} more</span>{/if}
                  </div>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="text-base-content/70">No workflows found.</p>
    {/if}
  </div>
</div>

{#if showWorkflowModal}
  <div class="modal modal-open">
    <div class="modal-box max-w-5xl">
      <h3 class="font-bold text-lg mb-4">{editingWorkflowId ? 'Edit Workflow' : 'Add New Workflow'}</h3>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label class="form-control">
          <span class="label-text text-sm">Name</span>
          <input type="text" bind:value={workflowName} placeholder="WAN 2.2, Dasiwa ..." class="input input-bordered input-sm w-full" />
        </label>
        <label class="form-control">
          <span class="label-text text-sm">Template Path</span>
          <div class="flex gap-2">
            <input type="text" bind:value={workflowTemplatePath} placeholder="data/..." class="input input-bordered input-sm w-full font-mono" />
            <button
              type="button"
              class="btn btn-outline btn-sm shrink-0"
              onclick={() => onPeekTemplate(workflowTemplatePath)}
              disabled={!workflowTemplatePath.trim() || peekLoading}
            >
              {peekLoading ? '…' : 'Peek'}
            </button>
          </div>
        </label>
      </div>

      <label class="form-control mt-3">
        <span class="label-text text-sm">Description</span>
        <input type="text" bind:value={workflowDescription} placeholder="Brief description (shown in review page)" class="input input-bordered input-sm w-full" />
      </label>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
        <label class="form-control">
          <span class="label-text text-sm">Type</span>
          <select bind:value={workflowType} class="select select-bordered select-sm w-full">
            <option value="i2v">I2V</option>
            <option value="fl2v">FL2V</option>
            <option value="ref2v">Ref2V</option>
          </select>
        </label>
        <label class="form-control cursor-pointer flex-row items-center gap-2 mt-5">
          <input type="checkbox" bind:checked={workflowIsDefault} class="checkbox checkbox-sm" />
          <span class="label-text text-sm">Default {workflowType.toUpperCase()}</span>
        </label>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
        <label class="form-control">
          <span class="label-text text-sm">Group</span>
          <input list="workflow-groups-list" type="text" bind:value={workflowPresetGroup} placeholder="wan22" class="input input-bordered input-sm w-full" />
          <datalist id="workflow-groups-list">
            {#each Array.from(new Set([...allLoraGroups, ...workflows.map((w: any) => w.presetGroup).filter(Boolean)])) as g}
              <option value={g}></option>
            {/each}
          </datalist>
        </label>
        <label class="form-control">
          <span class="label-text text-sm">Quota Cost (credits/video)</span>
          <input type="number" min={1} step={1} bind:value={workflowQuotaCost} class="input input-bordered input-sm w-full" />
        </label>
      </div>

      <div class="mt-4">
        <div class="flex items-center justify-between mb-1">
          <span class="text-sm font-semibold">Quota cost rule sets</span>
          <span class="text-xs opacity-50">Edit the rules in Settings → Quota rule sets</span>
        </div>
        <p class="text-xs opacity-50 mb-2">Cost = (base + Σ additives) × Π multipliers, rounded once (min 1). Pick the sets this workflow charges by.</p>
        {#if quotaRuleSetNames.length === 0}
          <p class="text-xs opacity-40">No rule sets defined yet — cost is always {workflowQuotaCost} credit{workflowQuotaCost > 1 ? 's' : ''}/video.</p>
        {:else}
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            {#each quotaRuleSetNames as n (n)}
              <label class="flex items-start gap-2 p-2 rounded border border-base-300 hover:bg-base-200 cursor-pointer">
                <input
                  type="checkbox"
                  class="checkbox checkbox-primary checkbox-xs mt-1"
                  checked={(workflowQuotaCostRules as any[]).includes(`ruleset:${n}`)}
                  onchange={() => toggleWorkflowRuleSet(n)}
                />
                <span class="min-w-0">
                  <code class="text-xs">ruleset:{n}</code>
                  <span class="block text-xs opacity-60 break-words">{describeRuleSet(n, quotaRuleSetsEdit)}</span>
                </span>
              </label>
            {/each}
          </div>
        {/if}
        {#each (workflowQuotaCostRules as any[]).filter((r: any) => typeof r === 'string' && !quotaRuleSetNames.includes(r.replace(/^ruleset:/, ''))) as ref}
          <span class="badge badge-error badge-sm gap-1 mt-2 mr-1" title="Not defined in Settings — charges nothing">
            {ref} (undefined)<button class="ml-1" onclick={() => removeWorkflowRuleRef(ref)}>✕</button>
          </span>
        {/each}
        {#if (workflowQuotaCostRules as any[]).some((r: any) => typeof r !== 'string')}
          <div class="alert alert-warning py-2 mt-2 text-xs">
            <span>{(workflowQuotaCostRules as any[]).filter((r: any) => typeof r !== 'string').length} legacy inline rule(s) are still stored on this workflow and keep charging. Move them into a rule set, then clear them here.</span>
            <button class="btn btn-xs" onclick={clearInlineRules}>Clear inline rules</button>
          </div>
        {/if}
      </div>

      <div class="mt-4 rounded-lg border border-base-300 p-3 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-sm font-semibold">Engine &amp; Capabilities</span>
          <button type="button" class="btn btn-xs btn-outline" onclick={resetCapabilitiesToDefaults}>Reset to engine defaults</button>
        </div>
        <p class="text-xs opacity-50">
          Steps, resolutions and the free-step threshold are configurable per workflow; durations follow the engine defaults (e.g. 15s is MiniMax-only). Serverless-only workflows always go to RunPod — use for models whose weights only exist on the serverless image.
        </p>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label class="form-control">
            <span class="label-text text-sm">Engine (node stack)</span>
            <select bind:value={workflowEngine} onchange={onWorkflowEngineChange} class="select select-bordered select-sm w-full">
              <option value="wan">WAN</option>
              <option value="minimax">MiniMax H3</option>
            </select>
          </label>
          <label class="form-control">
            <span class="label-text text-sm">Run on</span>
            <select bind:value={workflowRunOn} class="select select-bordered select-sm w-full">
              <option value="auto">Auto (local queue + migration)</option>
              <option value="serverless">Serverless only (RunPod)</option>
            </select>
          </label>
        </div>
        <div class="text-sm">
          <div class="opacity-60 mb-1">Allowed iteration steps</div>
          <div class="flex flex-wrap gap-1">
            {#each [...KNOWN_STEPS] as v}
              <button
                type="button"
                class="badge badge-sm cursor-pointer"
                class:badge-ghost={!workflowSteps.includes(v)}
                class:badge-primary={workflowSteps.includes(v)}
                onclick={() => toggleNumberIn(workflowSteps, v, setWorkflowSteps)}
              >
                {v}
              </button>
            {/each}
          </div>
        </div>
        <div class="text-sm">
          <div class="opacity-60 mb-1">Allowed resolutions</div>
          <div class="flex flex-wrap gap-1">
            {#each [...KNOWN_RESOLUTIONS] as r}
              <button
                type="button"
                class="badge badge-sm cursor-pointer"
                class:badge-ghost={!workflowResolutions.includes(r)}
                class:badge-primary={workflowResolutions.includes(r)}
                onclick={() => toggleResolution(r)}
              >
                {r === '720p' ? 'ESRGAN 2x (720p)' : r === '720p-hd' ? '720p native (Wan)' : r === '768p' ? '768p (H3 two-stage)' : r}
              </button>
            {/each}
          </div>
          <span class="text-xs opacity-50 mt-1 block">
            ESRGAN 2x = 480p render upscaled 2x (id 720p). 720p native = Wan only, generated at 1280x720 (id 720p-hd). 768p = MiniMax H3 only, and needs a worker that declares h3_latent_upscale (or ENABLE_H3_TWO_STAGE_LOCAL).
          </span>
        </div>
        <label class="form-control">
          <span class="label-text text-sm">Free steps (up to)</span>
          <select bind:value={workflowFreeSteps} class="select select-bordered select-sm w-full max-w-xs">
            {#each workflowFreeStepOptions as s}
              <option value={s}>≤ {s} steps free for all users</option>
            {/each}
          </select>
          <span class="text-xs opacity-50 mt-1">
            Steps above this are premium (advanced-features only). An 8-NFE turbo workflow that should be usable by everyone should set this to 8.
          </span>
        </label>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="text-sm">Tags</span>
            <span class="text-xs opacity-40">optional</span>
          </div>
          <div class="flex flex-wrap gap-1 mb-2 min-h-5">
            {#each workflowTags as t}
              <span class="badge badge-sm badge-primary gap-1">{t} <button onclick={() => removeWorkflowTag(t)}>✕</button></span>
            {/each}
          </div>
          <div class="join w-full">
            <input
              type="text"
              class="input input-bordered input-sm join-item flex-1"
              placeholder="Add tag"
              bind:value={workflowTagInput}
              onkeydown={(e) => {
                if (e.key === 'Enter') addWorkflowTag(workflowTagInput);
              }}
            />
            <button class="btn btn-sm join-item" onclick={() => addWorkflowTag(workflowTagInput)}>Add</button>
          </div>
        </div>
        <div class="flex flex-col gap-2 justify-end">
          <label class="cursor-pointer flex items-center gap-2">
            <input type="checkbox" bind:checked={workflowAutoInclude} class="checkbox checkbox-sm" />
            <span class="text-sm">Auto-include new matching LoRAs</span>
          </label>
          <button class="btn btn-sm btn-outline w-fit" onclick={suggestAndApplyLoras}>✨ Suggest matching LoRAs</button>
        </div>
      </div>

      <div class="divider my-3 text-xs">LoRAs — {workflowCompatibleLoras.length} selected</div>

      <div class="mb-3">
        <div class="text-xs opacity-60 mb-1">LoRA sets (edit them in Settings → LoRA sets)</div>
        {#if loraSetNames.length === 0}
          <p class="text-xs opacity-40">No sets defined yet.</p>
        {:else}
          <div class="flex flex-wrap gap-2">
            {#each loraSetNames as n (n)}
              <label
                class="flex items-center gap-2 px-2 py-1 rounded border border-base-300 hover:bg-base-200 cursor-pointer text-xs"
                title={expandLoraSet(n, loraSetsEdit).map((id) => loraLabel(id, loraPresets)).join(', ')}
              >
                <input
                  type="checkbox"
                  class="checkbox checkbox-primary checkbox-xs"
                  checked={workflowCompatibleLoras.includes(`set:${n}`)}
                  onchange={() => toggleWorkflowSet(n)}
                />
                <code>set:{n}</code>
                <span class="opacity-60">{expandLoraSet(n, loraSetsEdit).length} LoRAs</span>
              </label>
            {/each}
          </div>
        {/if}
        {#each workflowCompatibleLoras.filter((id) => id.startsWith('set:') && !loraSetNames.includes(id.slice(4))) as ref}
          <span class="badge badge-error badge-sm gap-1 mt-2 mr-1" title="Not defined in Settings — adds no LoRAs">
            {ref} (undefined)<button class="ml-1" onclick={() => toggleWorkflowSet(ref.slice(4))}>✕</button>
          </span>
        {/each}
      </div>

      <div class="flex flex-wrap gap-2 mb-2 items-center">
        <select class="select select-bordered select-xs" bind:value={workflowSelectedGroupFilter}>
          <option value="all">All groups</option>
          {#each allLoraGroups as g}<option value={g}>{g}</option>{/each}
        </select>
        <select class="select select-bordered select-xs" bind:value={workflowSelectedTagFilter}>
          <option value="all">All tags</option>
          {#each allLoraTags as t}<option value={t}>{t}</option>{/each}
        </select>
        <button class="btn btn-xs" onclick={bulkSelectLorasByFilter}>Add filtered</button>
        <span class="opacity-20">|</span>
        <button class="btn btn-xs btn-ghost" onclick={selectAllLorasInModal}>All</button>
        <button class="btn btn-xs btn-ghost" onclick={clearAllLorasInModal}>None</button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[320px] overflow-y-auto p-2 border border-base-200 rounded-lg">
        {#each loraPresets as lora (lora.id)}
          {@const hiddenByTag = workflowSelectedTagFilter !== 'all' && !(lora.tags || []).includes(workflowSelectedTagFilter)}
          {@const hiddenByGroup = workflowSelectedGroupFilter !== 'all' && lora.presetGroup !== workflowSelectedGroupFilter}
          {#if !hiddenByTag && !hiddenByGroup}
            <label
              class="flex items-center gap-2 p-2 rounded hover:bg-base-200 cursor-pointer border border-transparent"
              class:!border-primary={workflowCompatibleLoras.includes(lora.id)}
              class:bg-base-200={workflowCompatibleLoras.includes(lora.id)}
            >
              <input type="checkbox" class="checkbox checkbox-primary checkbox-xs" checked={workflowCompatibleLoras.includes(lora.id)} onchange={() => toggleLoraInModal(lora.id)} />
              <div class="flex-1 min-w-0">
                <span class="text-sm truncate block" title={lora.id}>{lora.label}</span>
                <span class="text-[10px] opacity-50">{lora.presetGroup || '—'} · {lora.chain}</span>
              </div>
            </label>
          {/if}
        {/each}
      </div>

      <div class="modal-action">
        <button class="btn btn-ghost btn-sm" onclick={closeWorkflowModal} disabled={savingWorkflow}>Cancel</button>
        <button class="btn btn-primary btn-sm" onclick={saveWorkflow} disabled={savingWorkflow}>
          {savingWorkflow ? 'Saving...' : editingWorkflowId ? 'Update' : 'Create'}
        </button>
      </div>
    </div>
    <button class="modal-backdrop" type="button" onclick={closeWorkflowModal} aria-label="Close modal"></button>
  </div>
{/if}

{#if showLoraBulkModal}
  <div class="modal modal-open">
    <div class="modal-box max-w-3xl">
      <h3 class="font-bold text-lg mb-4">Bulk Assign LoRAs to Workflows</h3>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h4 class="font-semibold text-sm mb-2">Select LoRAs ({bulkSelectedLoraIds.length})</h4>
          <div class="border border-base-300 rounded-lg max-h-80 overflow-y-auto p-2 space-y-1">
            {#each loraPresets as p}
              <label class="flex items-center gap-2 p-1 hover:bg-base-200 rounded cursor-pointer">
                <input
                  type="checkbox"
                  class="checkbox checkbox-xs"
                  checked={bulkSelectedLoraIds.includes(p.id)}
                  onchange={(e) => {
                    bulkSelectedLoraIds = e.currentTarget.checked
                      ? [...bulkSelectedLoraIds, p.id]
                      : bulkSelectedLoraIds.filter((x) => x !== p.id);
                  }}
                />
                <span class="text-xs truncate">{p.label}</span>
                <span class="badge badge-xs text-[10px] badge-ghost ml-auto">{p.presetGroup}</span>
              </label>
            {/each}
          </div>
          <div class="flex gap-1 mt-2 flex-wrap">
            {#each allLoraGroups.slice(0, 4) as g}
              <button
                class="btn btn-xs btn-ghost"
                onclick={() => {
                  bulkSelectedLoraIds = loraPresets.filter((x: any) => x.presetGroup === g).map((x: any) => x.id);
                }}
              >
                Select {g}
              </button>
            {/each}
          </div>
        </div>
        <div>
          <h4 class="font-semibold text-sm mb-2">Target Workflows ({bulkTargetWorkflowIds.length})</h4>
          <div class="border border-base-300 rounded-lg max-h-80 overflow-y-auto p-2 space-y-1">
            {#each workflows as w}
              <label class="flex items-center gap-2 p-1 hover:bg-base-200 rounded cursor-pointer">
                <input
                  type="checkbox"
                  class="checkbox checkbox-xs"
                  checked={bulkTargetWorkflowIds.includes(w.id)}
                  onchange={(e) => {
                    bulkTargetWorkflowIds = e.currentTarget.checked
                      ? [...bulkTargetWorkflowIds, w.id]
                      : bulkTargetWorkflowIds.filter((x) => x !== w.id);
                  }}
                />
                <span class="text-xs truncate">{w.name}</span>
                <span class="badge badge-xs text-[10px] badge-ghost">{w.workflowType}</span>
              </label>
            {/each}
          </div>
          <div class="form-control mt-3">
            <label class="label" for="bulk-action-select"><span class="label-text text-xs">Action</span></label>
            <select id="bulk-action-select" class="select select-bordered select-sm" bind:value={bulkAction}>
              <option value="add">Add to workflows</option>
              <option value="remove">Remove from workflows</option>
              <option value="set">Set exactly (replace)</option>
            </select>
          </div>
        </div>
      </div>
      <div class="modal-action">
        <button class="btn btn-ghost" onclick={() => (showLoraBulkModal = false)}>Cancel</button>
        <button class="btn btn-primary" onclick={bulkUpdateWorkflows} disabled={savingWorkflow}>
          Apply to {bulkTargetWorkflowIds.length} workflows
        </button>
      </div>
    </div>
    <button class="modal-backdrop" type="button" onclick={() => (showLoraBulkModal = false)} aria-label="Close"></button>
  </div>
{/if}
