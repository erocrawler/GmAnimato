<script lang="ts">
  import { SET_NAME_RE, describeRuleSet } from './adminHelpers';

  interface Props {
    quotaRuleSetsEdit: Record<string, any[]>;
    quotaRuleSetNames: string[];
    workflows: any[];
    loraPresets: any[];
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let {
    quotaRuleSetsEdit = $bindable(),
    quotaRuleSetNames,
    workflows,
    loraPresets,
    showNotification,
  }: Props = $props();

  let quotaRuleSetNameInput = $state('');

  function addQuotaRuleSet() {
    const name = quotaRuleSetNameInput.trim();
    if (!SET_NAME_RE.test(name) || name.length > 64) {
      showNotification('Rule set name: letters, digits, - and _ (max 64)', 'error');
      return;
    }
    if (quotaRuleSetsEdit[name] !== undefined) {
      showNotification(`Rule set "${name}" already exists`, 'error');
      return;
    }
    quotaRuleSetsEdit[name] = [];
    quotaRuleSetNameInput = '';
  }

  function quotaRuleSetUsage(name: string): number {
    const ref = `ruleset:${name}`;
    return (workflows || []).filter((w: any) => (w.quotaCostRules || []).includes(ref)).length;
  }

  function removeQuotaRuleSet(name: string) {
    const used = quotaRuleSetUsage(name);
    if (
      used > 0 &&
      !confirm(`"${name}" is used by ${used} workflow(s). Delete anyway? (references stay dangling and charge nothing)`)
    ) {
      return;
    }
    delete quotaRuleSetsEdit[name];
  }

  function addRuleToSet(name: string) {
    quotaRuleSetsEdit[name].push({
      id: `rule-${Math.random().toString(36).slice(2, 7)}`,
      label: '',
      multiplier: 2,
      additive: undefined,
      when: {},
    });
  }

  function removeRuleFromSet(name: string, idx: number) {
    quotaRuleSetsEdit[name].splice(idx, 1);
  }

  function setRuleWhen(rule: any, patch: Record<string, unknown>) {
    rule.when = { ...(rule.when || {}), ...patch };
  }

  function toggleRuleLora(rule: any, loraId: string) {
    const list: string[] = rule.when?.usingLoras || [];
    setRuleWhen(rule, {
      usingLoras: list.includes(loraId)
        ? list.filter((id) => id !== loraId)
        : [...list, loraId],
    });
  }
</script>

<div class="divider my-4 text-xs">Quota rule sets — workflows reference them as <code>ruleset:name</code></div>
<div class="flex flex-wrap gap-2 mb-1 items-center">
  <input
    class="input input-bordered input-sm w-56"
    placeholder="new rule set name"
    bind:value={quotaRuleSetNameInput}
    onkeydown={(e) => {
      if (e.key === 'Enter') addQuotaRuleSet();
    }}
  />
  <button class="btn btn-sm btn-outline" onclick={addQuotaRuleSet}>+ Add rule set</button>
</div>
<p class="text-xs opacity-60 mb-3">
  Cost = (base + Σ additives) × Π multipliers, rounded once at the end (min 1). An additive (+/−) is added to the base <b>before</b> the multipliers,
  so "+1 with a reference video" is then scaled by the resolution / length multipliers. Rule order does not matter; the same rule id in two sets is charged once.
  Applied with the save button above.
</p>

{#snippet ruleEditor(rule: any, onRemove: () => void)}
  <div class="border border-base-300 rounded-lg p-3 space-y-2">
    <div class="flex flex-wrap items-center gap-2">
      <input type="text" bind:value={rule.id} class="input input-bordered input-xs w-40 font-mono" placeholder="rule id" title="Stable id — keep it, charges are de-duplicated by id" />
      <input type="text" placeholder="Label (optional)" bind:value={rule.label} class="input input-bordered input-xs flex-1 min-w-32" />
      <button class="btn btn-xs btn-error btn-ghost" onclick={onRemove}>✕</button>
    </div>
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span class="opacity-60">Add to base</span>
      <input type="number" step={1} bind:value={rule.additive} placeholder="0" class="input input-bordered input-xs w-20" title="Credits added to the base BEFORE multiplying (negative = discount)" />
      <span class="opacity-60">then multiply by ×</span>
      <input type="number" min={0.1} step={0.1} bind:value={rule.multiplier} placeholder="1" class="input input-bordered input-xs w-20" title="Multiplier — below 1 is a discount" />
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
      <label class="flex items-center gap-2">
        <span class="opacity-60 shrink-0">Duration ≥</span>
        <select
          class="select select-bordered select-xs"
          value={String(rule.when?.minDuration ?? '')}
          onchange={(e) => setRuleWhen(rule, { minDuration: e.currentTarget.value === '' ? undefined : +e.currentTarget.value })}
        >
          <option value="">(any)</option>
          <option value="6">6s</option>
          <option value="8">8s</option>
          <option value="10">10s</option>
          <option value="15">15s</option>
        </select>
      </label>
      <label class="flex items-center gap-2">
        <span class="opacity-60 shrink-0">Resolution</span>
        <select
          class="select select-bordered select-xs"
          value={rule.when?.exactResolution ?? ''}
          onchange={(e) => setRuleWhen(rule, { exactResolution: e.currentTarget.value === '' ? undefined : e.currentTarget.value })}
        >
          <option value="">(any)</option>
          <option value="480p">480p</option>
          <option value="720p">ESRGAN 2x</option>
          <option value="720p-hd">720p native (Wan)</option>
          <option value="768p">768p (H3 two-stage)</option>
        </select>
      </label>
      <label class="flex items-center gap-2">
        <span class="opacity-60 shrink-0">Ref video</span>
        <select
          class="select select-bordered select-xs"
          value={rule.when?.hasRefVideo === true ? 'yes' : rule.when?.hasRefVideo === false ? 'no' : ''}
          onchange={(e) => setRuleWhen(rule, { hasRefVideo: e.currentTarget.value === '' ? undefined : e.currentTarget.value === 'yes' })}
        >
          <option value="">(any)</option>
          <option value="yes">with video</option>
          <option value="no">without video</option>
        </select>
      </label>
    </div>
    <details class="text-xs">
      <summary class="cursor-pointer opacity-60">Only when these LoRAs are used{(rule.when?.usingLoras || []).length ? ` (${rule.when.usingLoras.length})` : ' (any)'}</summary>
      <div class="flex flex-wrap gap-1 mt-1">
        {#each loraPresets as lora}
          <button
            class="badge badge-xs badge-ghost cursor-pointer"
            class:badge-secondary={(rule.when?.usingLoras || []).includes(lora.id)}
            onclick={() => toggleRuleLora(rule, lora.id)}
          >
            {lora.label}
          </button>
        {/each}
      </div>
    </details>
  </div>
{/snippet}

{#if quotaRuleSetNames.length === 0}
  <p class="text-base-content/70 text-sm">No rule sets yet.</p>
{:else}
  <div class="space-y-3">
    {#each quotaRuleSetNames as rsName (rsName)}
      <div class="border border-base-300 rounded-lg p-3 bg-base-100">
        <div class="flex flex-wrap items-center gap-2 mb-1">
          <code class="text-sm font-bold">ruleset:{rsName}</code>
          <span class="badge badge-sm badge-ghost">{(quotaRuleSetsEdit[rsName] || []).length} rule(s)</span>
          <span class="badge badge-sm badge-ghost">used by {quotaRuleSetUsage(rsName)} workflow(s)</span>
          <span class="flex-1"></span>
          <button class="btn btn-xs btn-outline" onclick={() => addRuleToSet(rsName)}>+ Add rule</button>
          <button class="btn btn-xs btn-ghost text-error" onclick={() => removeQuotaRuleSet(rsName)}>Delete</button>
        </div>
        <p class="text-xs opacity-60 mb-2">{describeRuleSet(rsName, quotaRuleSetsEdit)}</p>
        <div class="space-y-2">
          {#each quotaRuleSetsEdit[rsName] || [] as rule, ri (ri)}
            {@render ruleEditor(rule, () => removeRuleFromSet(rsName, ri))}
          {/each}
        </div>
      </div>
    {/each}
  </div>
{/if}
