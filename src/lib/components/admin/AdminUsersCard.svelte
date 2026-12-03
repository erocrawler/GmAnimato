<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { _ } from 'svelte-i18n';
  import Pagination from '$lib/components/Pagination.svelte';

  interface Props {
    users: any[];
    userPage: number;
    userTotalPages: number;
    userTotal: number;
    userSearch: string;
    availableRoleNames: string[];
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let {
    users = $bindable(),
    userPage,
    userTotalPages,
    userTotal,
    userSearch,
    availableRoleNames,
    showNotification,
  }: Props = $props();

  let searchQuery = $state(untrack(() => userSearch || ''));
  $effect(() => {
    searchQuery = userSearch || '';
  });

  let showRoleModal = $state(false);
  let editingUser = $state<{ id: string; username: string; roles: string[] } | null>(null);
  let roleInput = $state('');
  let roleExpirations = $state<Record<string, string | null>>({});

  async function setUserPage(page: number) {
    const url = new URL(window.location.href);
    url.searchParams.set('userPage', page.toString());
    await goto(url.pathname + url.search, { noScroll: true, replaceState: false });
  }

  async function searchUsers() {
    const url = new URL(window.location.href);
    url.searchParams.set('userSearch', searchQuery);
    url.searchParams.set('userPage', '1');
    await goto(url.pathname + url.search, { noScroll: true, replaceState: false });
  }

  async function clearSearch() {
    const url = new URL(window.location.href);
    url.searchParams.delete('userSearch');
    url.searchParams.set('userPage', '1');
    await goto(url.pathname + url.search, { noScroll: true, replaceState: false });
  }

  async function updateUserRole(userId: string, username: string, currentRoles: string[]) {
    const roles = currentRoles || [];
    editingUser = { id: userId, username, roles };
    roleInput = roles.join(', ');
    roleExpirations = {};
    try {
      const res = await fetch(`/api/admin/users/${userId}/roles`);
      if (res.ok) {
        const resData = await res.json();
        roleExpirations = resData.expirations || {};
      }
    } catch (err) {
      console.error('Failed to load role expirations:', err);
    }
    showRoleModal = true;
  }

  async function saveUserRole() {
    if (!editingUser) return;
    const updatedRoles = roleInput.split(',').map((r) => r.trim()).filter((r) => r);

    try {
      const response = await fetch(`/api/admin/users/${editingUser.id}/roles`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roles: updatedRoles, expirations: roleExpirations }),
      });

      if (response.ok) {
        showNotification($_('admin.users.roleUpdated'), 'success');
        users = users.map((u: any) =>
          u.id === editingUser!.id ? { ...u, roles: updatedRoles } : u,
        );
        closeRoleModal();
      } else {
        const error = await response.json();
        showNotification(
          $_('admin.users.roleError', { values: { error: error.error || 'Failed to update role' } }),
          'error',
        );
      }
    } catch (err) {
      showNotification($_('common.error') + ': ' + String(err), 'error');
    }
  }

  function closeRoleModal() {
    showRoleModal = false;
    editingUser = null;
    roleInput = '';
    roleExpirations = {};
  }

  function toggleRole(role: string) {
    const roles = roleInput.split(',').map((r) => r.trim()).filter((r) => r);
    const index = roles.indexOf(role);
    if (index > -1) roles.splice(index, 1);
    else roles.push(role);
    roleInput = roles.join(', ');
  }

  function isRoleSelected(role: string) {
    const roles = roleInput.split(',').map((r) => r.trim()).filter((r) => r);
    return roles.includes(role);
  }

  function getRoleExpiryDatetime(role: string): string {
    const iso = roleExpirations[role];
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function setRoleExpiryDatetime(role: string, value: string) {
    if (!value) {
      roleExpirations = { ...roleExpirations, [role]: null };
    } else {
      roleExpirations = { ...roleExpirations, [role]: new Date(value).toISOString() };
    }
  }

  function clearRoleExpiry(role: string) {
    roleExpirations = { ...roleExpirations, [role]: null };
  }
</script>

<div class="card bg-base-200 shadow-xl">
  <div class="card-body">
    <h2 class="card-title text-2xl mb-4">{$_('admin.users.title')}</h2>

    <div class="form-control mb-4">
      <div class="join w-full max-w-md">
        <input
          type="text"
          placeholder={$_('admin.users.search')}
          class="input input-bordered join-item flex-1"
          bind:value={searchQuery}
          onkeydown={(e) => e.key === 'Enter' && searchUsers()}
        />
        <button class="btn join-item" onclick={searchUsers}>
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          {$_('admin.users.searchButton')}
        </button>
        {#if userSearch}
          <button class="btn join-item btn-ghost" onclick={clearSearch}>
            {$_('admin.users.clearSearch')}
          </button>
        {/if}
      </div>
    </div>

    <div class="overflow-x-auto">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>{$_('admin.users.table.username')}</th>
            <th>{$_('admin.users.table.email')}</th>
            <th>{$_('admin.users.table.roles')}</th>
            <th>{$_('admin.users.table.videos')}</th>
            <th>{$_('admin.users.table.createdAt')}</th>
            <th>{$_('admin.users.table.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {#each users as user}
            <tr>
              <td class="font-semibold">{user.username}</td>
              <td>{user.email || '-'}</td>
              <td>
                <div class="flex gap-1 flex-wrap">
                  {#each (user.roles || []) as role}
                    <span class="badge badge-sm" class:badge-primary={role === 'admin'}>
                      {role}
                    </span>
                  {/each}
                </div>
              </td>
              <td>{user.videoCount}</td>
              <td class="text-sm">{new Date(user.created_at).toLocaleDateString()}</td>
              <td>
                <button
                  class="btn btn-xs btn-outline"
                  onclick={() => updateUserRole(user.id, user.username, user.roles)}
                >
                  {$_('admin.users.editRoles')}
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="flex flex-wrap justify-between items-center gap-4 mt-4">
      <div class="text-sm text-base-content/70">
        {$_('admin.users.total', { values: { count: userTotal } })}
      </div>

      <Pagination
        currentPage={userPage}
        totalPages={userTotalPages}
        onPageChange={setUserPage}
      />
    </div>
  </div>
</div>

{#if showRoleModal && editingUser}
  <div class="modal modal-open">
    <div class="modal-box max-w-3xl">
      <h3 class="font-bold text-lg mb-4">{$_('admin.users.roleModal.title', { values: { username: editingUser.username } })}</h3>

      <div class="mb-4">
        <p class="text-sm text-base-content/70 mb-2">Select roles:</p>
        <div class="flex flex-wrap gap-2 mb-4">
          {#each availableRoleNames as roleName}
            <button
              class="btn btn-sm"
              class:btn-primary={isRoleSelected(roleName)}
              class:btn-outline={!isRoleSelected(roleName)}
              onclick={() => toggleRole(roleName)}
            >
              {roleName}
            </button>
          {/each}
        </div>

        <div class="space-y-2 mt-2">
          {#each availableRoleNames.filter((r: string) => isRoleSelected(r)) as selRole}
            <div class="flex items-center gap-2 border border-base-300 rounded-lg p-2">
              <span class="badge badge-primary badge-sm shrink-0">{selRole}</span>
              <span class="text-xs opacity-60 shrink-0">Expires:</span>
              <input
                type="datetime-local"
                class="input input-bordered input-sm flex-1"
                value={getRoleExpiryDatetime(selRole)}
                onchange={(e) => setRoleExpiryDatetime(selRole, e.currentTarget.value)}
              />
              <button class="btn btn-xs btn-ghost" onclick={() => clearRoleExpiry(selRole)} title="Clear expiry (permanent)">✕</button>
            </div>
          {/each}
          {#if availableRoleNames.filter((r: string) => isRoleSelected(r)).length === 0}
            <p class="text-xs opacity-50">Select roles above to set optional expiration dates.</p>
          {/if}
        </div>
      </div>

      <div class="form-control mb-4">
        <label class="label" for="role-input">
          <span class="label-text">Roles (comma-separated)</span>
        </label>
        <input
          id="role-input"
          type="text"
          bind:value={roleInput}
          placeholder="admin, premium, free"
          class="input input-bordered w-full"
        />
        <p class="label-text-alt text-base-content/60">
          Available: {availableRoleNames.join(', ')}
        </p>
      </div>

      <div class="modal-action">
        <button class="btn btn-ghost" onclick={closeRoleModal}>{$_('common.cancel')}</button>
        <button class="btn btn-primary" onclick={saveUserRole}>{$_('admin.users.roleModal.save')}</button>
      </div>
    </div>
    <button
      class="modal-backdrop"
      type="button"
      onclick={closeRoleModal}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && closeRoleModal()}
      aria-label="Close modal"
    ></button>
  </div>
{/if}
