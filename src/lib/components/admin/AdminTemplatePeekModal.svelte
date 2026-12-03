<script lang="ts">
  interface Props {
    show: boolean;
    loading: boolean;
    error: string;
    path: string;
    result: any;
    workflow: any;
    onClose: () => void;
  }

  let { show, loading, error, path, result, workflow, onClose }: Props = $props();
</script>

{#if show}
  <div class="modal modal-open">
    <div class="modal-box max-w-4xl">
      <h3 class="font-bold text-lg mb-1 flex items-center gap-2 flex-wrap">
        Template peek
        {#if workflow}
          <span class="badge badge-ghost badge-sm">{workflow.name}</span>
          <span class="badge badge-ghost badge-sm">{workflow.workflowType?.toUpperCase()}</span>
          <span class="badge badge-ghost badge-sm">engine: {workflow.engine || 'auto'}</span>
        {/if}
      </h3>
      <p class="text-xs opacity-60 font-mono mb-3 break-all">{path}</p>

      {#if error}
        <div class="alert alert-error py-2 mb-3"><span>{error}</span></div>
      {:else if loading}
        <div class="flex items-center gap-2 py-4"><span class="loading loading-spinner loading-sm"></span> Checking template…</div>
      {:else if result}
        {#if result.exists === false}
          <div class="alert alert-error py-2 mb-3"><span>File not found: {result.path}</span></div>
        {:else if result.error}
          <div class="alert alert-error py-2 mb-3"><span>{result.error}</span></div>
        {:else}
          <div class="grid grid-cols-2 md:grid-cols-4 gap-2 text-center mb-3">
            <div class="rounded-lg border border-base-300 p-2">
              <div class="text-lg font-bold" class:text-success={result.jsonValid} class:text-error={!result.jsonValid}>{result.jsonValid ? 'Valid' : 'Invalid'}</div>
              <div class="text-xs opacity-60">JSON</div>
            </div>
            <div class="rounded-lg border border-base-300 p-2">
              <div class="text-lg font-bold">{result.nodeCount ?? 0}</div>
              <div class="text-xs opacity-60">nodes</div>
            </div>
            <div class="rounded-lg border border-base-300 p-2">
              <div class="text-lg font-bold capitalize">{result.style}</div>
              <div class="text-xs opacity-60">structure</div>
            </div>
            <div class="rounded-lg border border-base-300 p-2">
              <div class="text-lg font-bold capitalize">{result.engineGuess || 'unknown'}</div>
              <div class="text-xs opacity-60">engine</div>
            </div>
          </div>

          {#if result.parseError}
            <div class="alert alert-warning py-2 mb-2"><span class="text-xs">Parse error after placeholder substitution: {result.parseError}</span></div>
          {/if}

          {#if !result.rawValid}
            <div class="text-xs opacity-70 mb-2">
              Raw file is not plain JSON (expected for .tmpl with bare placeholders like <code>{'{seed}'}</code>) — validated after substituting its <b>{result.placeholders.length}</b> placeholder(s).
            </div>
          {/if}

          <div class="flex flex-wrap gap-1.5 mb-3">
            {#if result.placeholders?.length}
              {#each result.placeholders as ph}
                <span class="badge badge-xs badge-outline font-mono">{'{' + ph + '}'}</span>
              {/each}
            {:else}
              <span class="text-xs opacity-50">No {'{placeholders}'} found</span>
            {/if}
          </div>

          {#if result.checks}
            <div class="flex flex-wrap gap-2 mb-3 text-xs">
              <span class="badge badge-sm" class:badge-success={result.checks.encoder} class:badge-error={!result.checks.encoder}>encoder</span>
              <span class="badge badge-sm" class:badge-success={result.checks.sampler} class:badge-error={!result.checks.sampler}>sampler</span>
              <span class="badge badge-sm" class:badge-success={result.checks.decoder} class:badge-error={!result.checks.decoder}>decoder</span>
              <span class="badge badge-sm" class:badge-success={result.checks.videoOutput} class:badge-error={!result.checks.videoOutput}>video output</span>
            </div>
          {/if}

          {#if result.baseModelNames?.length}
            <div class="mb-3">
              <div class="text-xs opacity-70 mb-1">Base model{result.baseModelNames.length > 1 ? 's' : ''} loaded by this template:</div>
              <div class="flex flex-wrap gap-1.5">
                {#each result.baseModelNames as m}
                  <span class="badge badge-sm badge-primary font-mono break-all max-w-full">{m}</span>
                {/each}
              </div>
            </div>
          {/if}

          {#if result.modelRefs?.length}
            <details class="mb-3 text-xs">
              <summary class="cursor-pointer opacity-70">Referenced model files ({result.modelRefs.length})</summary>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-1 max-h-40 overflow-y-auto">
                {#each result.modelRefs as r}
                  <span class="font-mono truncate" title={r.file}><span class="badge badge-ghost badge-xs mr-1">{r.kind}</span>{r.file}</span>
                {/each}
              </div>
            </details>
          {/if}

          {#if result.classes?.length}
            <details class="mb-3 text-xs">
              <summary class="cursor-pointer opacity-70">Node types ({result.classes.length})</summary>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-1 max-h-40 overflow-y-auto">
                {#each result.classes as c}
                  <span class="font-mono truncate"><b>{c.count}</b>× {c.type}</span>
                {/each}
              </div>
            </details>
          {/if}

          <pre class="rounded-lg bg-base-200 p-3 overflow-auto max-h-[45vh] text-[11px] leading-snug font-mono">{result.preview}</pre>
        {/if}
      {/if}

      <div class="modal-action">
        <button class="btn btn-sm" onclick={onClose}>Close</button>
      </div>
    </div>
    <button class="modal-backdrop" type="button" onclick={onClose} aria-label="Close modal"></button>
  </div>
{/if}
