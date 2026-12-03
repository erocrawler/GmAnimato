<script lang="ts">
  interface Props {
    settings: any;
    showNotification: (msg: string, type?: 'success' | 'error' | 'info') => void;
  }

  let { settings = $bindable(), showNotification }: Props = $props();

  const roleList = $derived(settings.roles ?? []);

  let showRoleConfigModal = $state(false);
  let editingRoleIndex = $state<number | null>(null);
  let editingRoleName = $state('');
  let editingRoleSponsorTier = $state('');
  let editingRoleDescription = $state('');
  let editingRoleQuota = $state('');
  let editingRoleAllowAdvancedFeatures = $state(false);

  function addRoleConfig() {
    const roles = settings.roles ?? [];
    const newRole = {
      name: `role-${roles.length + 1}`,
      sponsorTier: undefined,
      description: '',
      dailyQuota: undefined,
    };
    settings = {
      ...settings,
      roles: [...roles, newRole],
    };
  }

  function removeRoleConfig(index: number) {
    const roles = [...(settings.roles ?? [])];
    const removedRole = roles[index];
    roles.splice(index, 1);

    const quotaPerDay = { ...settings.quotaPerDay };
    delete quotaPerDay[removedRole.name];

    settings = {
      ...settings,
      roles,
      quotaPerDay,
    };
  }

  function editRoleConfig(index: number) {
    const role = settings.roles?.[index];
    if (!role) return;

    editingRoleIndex = index;
    editingRoleName = role.name;
    editingRoleSponsorTier = role.sponsorTier || '';
    editingRoleDescription = role.description || '';
    editingRoleQuota = settings.quotaPerDay?.[role.name]?.toString() || '10';
    editingRoleAllowAdvancedFeatures = role.allowAdvancedFeatures || false;
    showRoleConfigModal = true;
  }

  function saveRoleConfig() {
    if (editingRoleIndex === null) return;
    if (!editingRoleName.trim()) {
      showNotification('Role name is required', 'error');
      return;
    }

    const roles = [...(settings.roles ?? [])];
    const oldRoleName = roles[editingRoleIndex].name;

    roles[editingRoleIndex] = {
      name: editingRoleName.trim(),
      sponsorTier: editingRoleSponsorTier.trim() || undefined,
      description: editingRoleDescription.trim() || undefined,
      allowAdvancedFeatures: editingRoleAllowAdvancedFeatures,
    };

    const quotaPerDay = { ...settings.quotaPerDay };
    const quota = editingRoleQuota ? Number(editingRoleQuota) : 10;

    if (oldRoleName !== editingRoleName) {
      delete quotaPerDay[oldRoleName];
    }
    quotaPerDay[editingRoleName.trim()] = quota;

    settings = {
      ...settings,
      roles,
      quotaPerDay,
    };

    closeRoleConfigModal();
  }

  function closeRoleConfigModal() {
    showRoleConfigModal = false;
    editingRoleIndex = null;
    editingRoleName = '';
    editingRoleSponsorTier = '';
    editingRoleDescription = '';
    editingRoleQuota = '';
    editingRoleAllowAdvancedFeatures = false;
  }
</script>

<div class="divider">Role Configuration</div>

<div class="space-y-4">
  <p class="text-sm opacity-70">Manage user roles and their sponsor tier mappings.</p>

  <div class="flex justify-end mb-4">
    <button class="btn btn-sm btn-outline" onclick={addRoleConfig}>+ Add Role</button>
  </div>

  {#if roleList && roleList.length > 0}
    <div class="overflow-x-auto">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>Role Name</th>
            <th>Sponsor Tier Mapping</th>
            <th>Description</th>
            <th>Daily Quota</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {#each roleList as role, idx}
            <tr>
              <td class="font-semibold">{role.name}</td>
              <td>{role.sponsorTier || '-'}</td>
              <td class="text-sm opacity-70">{role.description || '-'}</td>
              <td>{settings.quotaPerDay?.[role.name] ?? 10}</td>
              <td>
                <button
                  class="btn btn-xs btn-outline"
                  onclick={() => editRoleConfig(idx)}
                >
                  Edit
                </button>
                <button
                  class="btn btn-xs btn-outline btn-error ml-2"
                  onclick={() => removeRoleConfig(idx)}
                >
                  Remove
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <p class="text-base-content/70">No roles configured. Click "Add Role" to create one.</p>
  {/if}
</div>

{#if showRoleConfigModal}
  <div class="modal modal-open">
    <div class="modal-box">
      <h3 class="font-bold text-lg mb-4">
        {editingRoleIndex !== null && settings.roles?.[editingRoleIndex]
          ? `Edit Role: ${settings.roles[editingRoleIndex].name}`
          : 'Add New Role'}
      </h3>

      <div class="form-control mb-4">
        <label class="label" for="role-name">
          <span class="label-text">Role Name</span>
        </label>
        <input
          id="role-name"
          type="text"
          bind:value={editingRoleName}
          placeholder="e.g., sponsor-tier"
          class="input input-bordered w-full"
        />
      </div>

      <div class="form-control mb-4">
        <label class="label" for="sponsor-tier">
          <span class="label-text">Sponsor Tier (from GmCrawler)</span>
          <span class="label-text-alt">Leave empty if not sponsor-based</span>
        </label>
        <input
          id="sponsor-tier"
          type="text"
          bind:value={editingRoleSponsorTier}
          placeholder="e.g., premium, vip"
          class="input input-bordered w-full"
        />
      </div>

      <div class="form-control mb-4">
        <label class="label" for="role-description">
          <span class="label-text">Description</span>
        </label>
        <input
          id="role-description"
          type="text"
          bind:value={editingRoleDescription}
          placeholder="User-friendly description"
          class="input input-bordered w-full"
        />
      </div>

      <div class="form-control mb-4">
        <label class="label" for="daily-quota">
          <span class="label-text">Daily Quota</span>
        </label>
        <input
          id="daily-quota"
          type="number"
          bind:value={editingRoleQuota}
          placeholder="10"
          class="input input-bordered w-full"
          min="0"
        />
      </div>

      <div class="form-control mb-4">
        <label class="label cursor-pointer" for="role-allow-advanced">
          <span class="label-text">Allow Advanced Features</span>
          <input
            id="role-allow-advanced"
            type="checkbox"
            bind:checked={editingRoleAllowAdvancedFeatures}
            class="toggle toggle-primary"
          />
        </label>
        <p class="text-xs opacity-70 px-1">Enable 720p resolution and other premium features</p>
      </div>

      <div class="modal-action">
        <button class="btn btn-ghost" onclick={closeRoleConfigModal}>Cancel</button>
        <button class="btn btn-primary" onclick={saveRoleConfig}>Apply</button>
      </div>
    </div>
    <button class="modal-backdrop" type="button" onclick={closeRoleConfigModal} aria-label="Close modal"></button>
  </div>
{/if}
