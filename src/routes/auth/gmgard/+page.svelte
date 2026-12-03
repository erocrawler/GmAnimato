<script lang="ts">
  import { enhance } from '$app/forms';
  import { _ } from 'svelte-i18n';
</script>

<div class="flex items-center justify-center min-h-[60vh]">
  <div class="card w-96 bg-base-100 shadow-xl">
    <div class="card-body">
      <h2 class="card-title">{$_('auth.gmgard.title')}</h2>
      <p>{$_('auth.gmgard.description')}</p>
      <form method="POST" use:enhance>
        <button type="submit" class="btn btn-primary w-full">
          {$_('auth.gmgard.button')}
        </button>
      </form>
    </div>
  </div>
</div>
