<script lang="ts">
  import { _ } from 'svelte-i18n';

  interface Props {
    currentPage: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    disabled?: boolean;
  }

  let { currentPage, totalPages, onPageChange, disabled = false }: Props = $props();
</script>

{#if totalPages > 1}
  <div class="flex justify-center mt-8">
    <div class="join">
      <button
        class="join-item btn"
        aria-label={$_('common.previous')}
        disabled={disabled || currentPage === 1}
        onclick={() => onPageChange(currentPage - 1)}
      >
        «
      </button>
      {#each Array.from({ length: totalPages }, (_, i) => i + 1) as pageNum}
        {#if pageNum === 1 || pageNum === totalPages || Math.abs(pageNum - currentPage) <= 2}
          <button
            class="join-item btn"
            class:btn-active={pageNum === currentPage}
            aria-current={pageNum === currentPage ? 'page' : undefined}
            disabled={disabled}
            onclick={() => onPageChange(pageNum)}
          >
            {pageNum}
          </button>
        {:else if pageNum === currentPage - 3 || pageNum === currentPage + 3}
          <button class="join-item btn btn-disabled" disabled aria-hidden="true">...</button>
        {/if}
      {/each}
      <button
        class="join-item btn"
        aria-label={$_('common.next')}
        disabled={disabled || currentPage === totalPages}
        onclick={() => onPageChange(currentPage + 1)}
      >
        »
      </button>
    </div>
  </div>
{/if}
