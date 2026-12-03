<script lang="ts">
  import { SET_NAME_RE, expandLoraSet, loraLabel } from './adminHelpers';
  import AdminQuotaRulesCard from './AdminQuotaRulesCard.svelte';

  interface Props {
    settings: any;
    loraSetsEdit: Record<string, string[]>;
    loraSetNames: string[];
    quotaRuleSetsEdit: Record<string, any[]>;
    quotaRuleSetNames: string[];
    workflows: any[];
    allLoraGroups: string[];
    saving?: boolean;
    onSave: () => void;
    onOpenBulkWithLoras: (loraIds: string[]) => void;
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let {
    settings = $bindable(),
    loraSetsEdit = $bindable(),
    loraSetNames,
    quotaRuleSetsEdit = $bindable(),
    quotaRuleSetNames,
    workflows,
    allLoraGroups,
    saving = false,
    onSave,
    onOpenBulkWithLoras,
    showNotification,
  }: Props = $props();

  let loraSetNameInput = $state('');
  let loraSetPick = $state<Record<string, string>>({});

  function addLoraPreset() {
    const next = {
      id: 'new-lora.safetensors',
      label: 'New LoRA',
      nodeId: '61:dyn1',
      default: 1,
      min: 0,
      max: 1.5,
      step: 0.05,
      chain: 'high' as const,
      isConfigurable: true,
      enabled: true,
      tags: [],
      presetGroup: 'Custom',
      autoAddToWorkflows: false,
    };
    settings = {
      ...settings,
      loraPresets: [...(settings.loraPresets || []), next],
    };
  }

  function removeLoraPreset(index: number) {
    const list = [...(settings.loraPresets || [])];
    list.splice(index, 1);
    settings = { ...settings, loraPresets: list };
  }

  function updateLoraPreset(index: number, field: string, value: string | number | boolean | string[]) {
    const list = [...(settings.loraPresets || [])];
    if (!list[index]) return;
    const preset = { ...list[index] } as any;
    if (['default', 'min', 'max', 'step'].includes(field)) {
      const num = Number(value);
      preset[field] = Number.isFinite(num) && num > 0 ? num : undefined;
    } else if (['enabled', 'autoAddToWorkflows', 'isConfigurable'].includes(field)) {
      preset[field] = Boolean(value);
    } else {
      preset[field] = value;
    }
    list[index] = preset;
    settings = { ...settings, loraPresets: list };
  }

  function addTagToLoraPreset(index: number, tag: string) {
    if (!tag.trim()) return;
    const list = [...(settings.loraPresets || [])];
    const preset = { ...list[index] } as any;
    const tags = new Set([...(preset.tags || []), tag.toLowerCase().trim()]);
    preset.tags = Array.from(tags);
    list[index] = preset;
    settings = { ...settings, loraPresets: list };
  }

  function removeTagFromLoraPreset(index: number, tag: string) {
    const list = [...(settings.loraPresets || [])];
    const preset = { ...list[index] } as any;
    preset.tags = (preset.tags || []).filter((t: string) => t !== tag);
    list[index] = preset;
    settings = { ...settings, loraPresets: list };
  }

  function loraSetUsage(name: string): number {
    const ref = `set:${name}`;
    const inWorkflows = (workflows || []).filter((w: any) => (w.compatibleLoraIds || []).includes(ref)).length;
    const inSets = Object.entries(loraSetsEdit).filter(([n, m]) => n !== name && (m as string[]).includes(ref)).length;
    return inWorkflows + inSets;
  }

  function addLoraSet() {
    const name = loraSetNameInput.trim();
    if (!SET_NAME_RE.test(name) || name.length > 64) {
      showNotification('Set name: letters, digits, - and _ (max 64)', 'error');
      return;
    }
    if (loraSetsEdit[name] !== undefined) {
      showNotification(`Set "${name}" already exists`, 'error');
      return;
    }
    loraSetsEdit[name] = [];
    loraSetNameInput = '';
  }

  function removeLoraSet(name: string) {
    const used = loraSetUsage(name);
    if (
      used > 0 &&
      !confirm(`"${name}" is referenced ${used} time(s). Delete anyway? (references stay dangling and are ignored)`)
    ) {
      return;
    }
    delete loraSetsEdit[name];
  }

  function addLoraSetMember(name: string, member: string) {
    if (!member || member === `set:${name}`) return;
    if (!(loraSetsEdit[name] ||= []).includes(member)) loraSetsEdit[name].push(member);
  }

  function removeLoraSetMember(name: string, idx: number) {
    loraSetsEdit[name].splice(idx, 1);
  }
</script>

<div class="card bg-base-200 shadow-xl mb-6">
  <div class="card-body">
    <div class="flex items-center justify-between mb-2 flex-wrap gap-2">
      <h2 class="card-title text-2xl">
        LoRA Presets
        <span class="badge badge-sm badge-info ml-2">{settings.loraPresets?.length || 0}</span>
      </h2>
    </div>
    <p class="text-xs opacity-50 mb-3">Group = model family (wan22 / dasiwa-...). Tags = style, optional.</p>

    {#if settings.loraPresets && settings.loraPresets.length > 0}
      {#each Array.from(new Set((settings.loraPresets as any[]).map((p: any) => p.presetGroup || 'Custom'))) as groupName}
        {@const groupPresets = (settings.loraPresets as any[]).map((p, idx) => ({ p, idx })).filter(({ p }: any) => (p.presetGroup || 'Custom') === groupName)}
        <div class="mb-6">
          <div class="flex items-center gap-2 mb-2">
            <h3 class="font-semibold">{groupName}</h3>
            <span class="badge badge-sm badge-ghost">{groupPresets.length}</span>
            <button
              class="btn btn-xs btn-ghost"
              onclick={() => onOpenBulkWithLoras(groupPresets.map(({ p }: any) => p.id))}
            >
              Add this group to workflows…
            </button>
          </div>
          <div class="overflow-x-auto">
            <table class="table table-zebra table-sm">
              <thead>
                <tr>
                  <th>ID / Label</th>
                  <th>Chain / Group</th>
                  <th>Tags</th>
                  <th>Default</th>
                  <th>Auto-add</th>
                  <th>Default ON</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {#each groupPresets as { p: preset, idx: i } (preset.id + i)}
                  <tr>
                    <td style="min-width: 240px;">
                      <div class="flex items-center gap-1">
                        <div class="flex-1">
                          <input type="text" class="input input-bordered input-xs w-full mb-1" value={preset.id} oninput={(e) => updateLoraPreset(i, 'id', e.currentTarget.value)} placeholder="file.safetensors" />
                          <input type="text" class="input input-bordered input-xs w-full" value={preset.label} oninput={(e) => updateLoraPreset(i, 'label', e.currentTarget.value)} placeholder="Display name" />
                        </div>
                        {#if (preset as any).isConfigurable === false}
                          <span class="badge badge-xs badge-warning rotate-0 shrink-0" title="Required for base model — prevents broken output if disabled (e.g. lightx2v)">req</span>
                        {/if}
                      </div>
                      {#if (preset as any).isConfigurable === false}
                        <div class="text-[9px] opacity-60 mt-1">
                          Required — can't be disabled. <button class="link text-[9px]" onclick={() => updateLoraPreset(i, 'isConfigurable', true)}>Make optional</button>
                        </div>
                      {/if}
                    </td>
                    <td>
                      <select class="select select-bordered select-xs" value={preset.chain} onchange={(e) => updateLoraPreset(i, 'chain', e.currentTarget.value)}>
                        <option value="high">High</option>
                        <option value="low">Low</option>
                      </select>
                      <div class="mt-1">
                        <input list="preset-groups-list" class="input input-bordered input-xs w-full" value={preset.presetGroup || 'Custom'} oninput={(e) => updateLoraPreset(i, 'presetGroup', e.currentTarget.value)} placeholder="wan22 / dasiwa-old / any name" />
                        <datalist id="preset-groups-list">
                          {#each allLoraGroups as g}<option value={g}></option>{/each}
                          {#each workflows.map((w: any) => w.presetGroup).filter(Boolean) as g}<option value={g}></option>{/each}
                        </datalist>
                      </div>
                    </td>
                    <td style="min-width: 160px;">
                      <div class="flex flex-wrap gap-1 mb-1">
                        {#each (preset.tags || []) as t}
                          <span class="badge badge-xs badge-outline gap-1">{t}<button class="ml-1" onclick={() => removeTagFromLoraPreset(i, t)}>✕</button></span>
                        {/each}
                      </div>
                      <div class="join join-horizontal mt-1">
                        <input
                          type="text"
                          placeholder="tag"
                          class="input input-bordered input-xs join-item w-20"
                          onkeydown={(e) => {
                            if (e.key === 'Enter') {
                              const val = (e.target as HTMLInputElement).value;
                              if (val) {
                                addTagToLoraPreset(i, val);
                                (e.target as HTMLInputElement).value = '';
                              }
                            }
                          }}
                        />
                      </div>
                    </td>
                    <td>
                      <input type="number" class="input input-bordered input-xs w-16" value={preset.default} min="0" step="0.01" oninput={(e) => updateLoraPreset(i, 'default', Number(e.currentTarget.value))} />
                      <div class="flex gap-1 mt-1">
                        <input title="min" type="number" class="input input-bordered input-xs w-12" value={preset.min ?? 0} step="0.01" oninput={(e) => updateLoraPreset(i, 'min', Number(e.currentTarget.value))} />
                        <input title="max" type="number" class="input input-bordered input-xs w-12" value={preset.max ?? 1.5} step="0.01" oninput={(e) => updateLoraPreset(i, 'max', Number(e.currentTarget.value))} />
                      </div>
                    </td>
                    <td class="text-center">
                      <input type="checkbox" class="toggle toggle-primary toggle-xs" checked={!!preset.autoAddToWorkflows} onchange={(e) => updateLoraPreset(i, 'autoAddToWorkflows', e.currentTarget.checked)} />
                    </td>
                    <td class="text-center">
                      {#if (preset as any).isConfigurable === false}
                        <span class="badge badge-xs badge-warning" title="Required — always on">ON</span>
                      {:else}
                        <input
                          type="checkbox"
                          class="toggle toggle-primary toggle-xs"
                          checked={((preset as any).defaultEnabled ?? (preset as any).enabled) !== false}
                          onchange={(e) => {
                            updateLoraPreset(i, 'defaultEnabled', e.currentTarget.checked);
                            updateLoraPreset(i, 'enabled', e.currentTarget.checked);
                          }}
                        />
                      {/if}
                    </td>
                    <td>
                      <div class="flex gap-1">
                        {#if (preset as any).isConfigurable !== false}
                          <button class="btn btn-xs btn-ghost h-6 min-h-0 px-1 text-[10px] opacity-40 hover:opacity-100" title="Make required (e.g. lightx2v on base model)" onclick={() => updateLoraPreset(i, 'isConfigurable', false)}>req</button>
                        {/if}
                        <button class="btn btn-xs btn-error btn-outline" onclick={() => removeLoraPreset(i)}>✕</button>
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/each}
    {:else}
      <p class="text-base-content/70">No LoRAs yet.</p>
    {/if}

    <div class="card-actions justify-end mt-4 gap-2">
      <button class="btn btn-sm btn-outline" onclick={addLoraPreset}>+ Add LoRA</button>
      <button class="btn btn-primary" onclick={onSave} disabled={saving}>
        {#if saving}<span class="loading loading-spinner loading-sm"></span>{/if}
        Save LoRA Presets &amp; Trigger Auto-Compat
      </button>
    </div>
    <p class="text-xs opacity-60 mt-2">
      Saving detects newly added LoRAs and auto-assigns them to workflows where <code>autoIncludeNewLoras=true</code> or tags overlap or LoRA has <code>autoAddToWorkflows</code>.
    </p>

    <div class="divider my-4 text-xs">LoRA sets — workflows reference them as <code>set:name</code></div>
    <div class="flex flex-wrap gap-2 mb-3 items-center">
      <input
        class="input input-bordered input-sm w-56"
        placeholder="new set name"
        bind:value={loraSetNameInput}
        onkeydown={(e) => {
          if (e.key === 'Enter') addLoraSet();
        }}
      />
      <button class="btn btn-sm btn-outline" onclick={addLoraSet}>+ Add set</button>
      <span class="text-xs opacity-60">
        A set only decides which LoRAs are available; the order in the list does not matter (the chain order and the order users see come from the LoRA preset list). Applied with the save button above.
      </span>
    </div>
    {#if loraSetNames.length === 0}
      <p class="text-base-content/70 text-sm">No sets yet.</p>
    {:else}
      <div class="space-y-3">
        {#each loraSetNames as setName (setName)}
          {@const members = loraSetsEdit[setName] || []}
          <div class="border border-base-300 rounded-lg p-3 bg-base-100">
            <div class="flex flex-wrap items-center gap-2 mb-2">
              <code class="text-sm font-bold">set:{setName}</code>
              <span class="badge badge-sm badge-ghost">{expandLoraSet(setName, loraSetsEdit).length} LoRAs expanded</span>
              <span class="badge badge-sm badge-ghost">used {loraSetUsage(setName)}×</span>
              <span class="flex-1"></span>
              <button class="btn btn-xs btn-ghost text-error" onclick={() => removeLoraSet(setName)}>Delete</button>
            </div>
            <div class="flex flex-wrap gap-1 mb-2">
              {#each members as member, mi (member)}
                {@const isSet = member.startsWith('set:')}
                {@const known = isSet ? loraSetNames.includes(member.slice(4)) : (settings.loraPresets || []).some((p: any) => p.id === member)}
                <span class="badge badge-sm gap-1 {isSet ? 'badge-primary' : 'badge-ghost'} {known ? '' : 'badge-error'}" title={known ? member : `${member} — not defined`}>
                  {isSet ? member : loraLabel(member, settings.loraPresets || [])}
                  <button class="opacity-60 hover:opacity-100" title="Remove" onclick={() => removeLoraSetMember(setName, mi)}>✕</button>
                </span>
              {/each}
              {#if members.length === 0}<span class="text-xs opacity-50">Empty — add LoRAs below.</span>{/if}
            </div>
            <select
              class="select select-bordered select-xs w-72"
              value={loraSetPick[setName] ?? ''}
              onchange={(e) => {
                addLoraSetMember(setName, e.currentTarget.value);
                e.currentTarget.value = '';
              }}
            >
              <option value="">+ add a LoRA or another set…</option>
              {#if loraSetNames.filter((n) => n !== setName && !members.includes(`set:${n}`)).length}
                <optgroup label="Sets">
                  {#each loraSetNames.filter((n) => n !== setName && !members.includes(`set:${n}`)) as n}
                    <option value={`set:${n}`}>set:{n} ({expandLoraSet(n, loraSetsEdit).length})</option>
                  {/each}
                </optgroup>
              {/if}
              <optgroup label="LoRAs">
                {#each (settings.loraPresets || []).filter((p: any) => !members.includes(p.id)) as p}
                  <option value={p.id}>{p.label} — {p.id}</option>
                {/each}
              </optgroup>
            </select>
          </div>
        {/each}
      </div>
    {/if}

    <AdminQuotaRulesCard
      bind:quotaRuleSetsEdit
      {quotaRuleSetNames}
      {workflows}
      loraPresets={settings.loraPresets || []}
      {showNotification}
    />
  </div>
</div>
