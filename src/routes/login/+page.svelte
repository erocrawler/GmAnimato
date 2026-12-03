<script lang="ts">
  import { goto, invalidateAll } from '$app/navigation';
  import { _ } from 'svelte-i18n';

  let { data } = $props<{ data: any }>();

  let username = $state('');
  let password = $state('');
  let error = $state('');
  let loading = $state(false);
  let isRegister = $state(false);
  let passcode = $state('');
  const registrationEnabled = $derived(data.registrationEnabled ?? true);
  const registrationPasscodeRequired = $derived<boolean>((data as any).registrationPasscodeRequired ?? false);

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    loading = true;

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isRegister ? 'register' : 'login',
          username,
          password,
          ...(isRegister ? { passcode } : {}),
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        const code = json.errorCode as string | undefined;
        const t = $_;
        const codeMap: Record<string, string> = {
          invalid_credentials: t('auth.errors.invalidCredentials'),
          registration_disabled: t('auth.errors.registrationDisabled'),
          invalid_passcode: t('auth.errors.invalidPasscode'),
          username_taken: t('auth.errors.usernameTaken'),
          missing_fields: t('auth.errors.missingFields'),
          password_too_short: t('auth.errors.passwordTooShort'),
          validation_error: json.error || t('auth.errors.validationError'),
        };
        error = (code && codeMap[code]) || json.error || t('auth.errors.authFailed');
        return;
      }

      await invalidateAll();
      await goto('/');
    } catch (err) {
      error = String(err);
    } finally {
      loading = false;
    }
  }

  function toggleMode() {
    if (!isRegister && !registrationEnabled) return; // Prevent toggling to register mode if disabled
    isRegister = !isRegister;
    error = '';
  }
</script>

<div class="hero min-h-[70vh] bg-base-200 rounded-lg">
  <div class="hero-content flex-col lg:flex-row-reverse">
    <div class="text-center lg:text-left lg:ml-8">
      <div class="mb-6 flex justify-center lg:justify-start">
        <img src="/images/LOGO_COLOR.png" alt="Logo" class="w-full h-auto" />
      </div>
      <h1 class="text-5xl font-bold">{isRegister ? $_('auth.register.welcome') : $_('auth.login.welcome')}</h1>
      <p class="py-6">
        {#if isRegister}
          {$_('auth.register.subtitle')}
        {:else}
          {$_('auth.login.subtitle')}
        {/if}
      </p>
    </div>

    <div class="card shrink-0 w-full max-w-sm shadow-2xl bg-base-100">
      <form class="card-body" onsubmit={handleSubmit} class:opacity-50={isRegister && !registrationEnabled} class:pointer-events-none={isRegister && !registrationEnabled}>
        <div class="text-center mb-4">
          <h2 class="text-2xl font-bold">{isRegister ? $_('auth.register.title') : $_('auth.login.title')}</h2>
        </div>

        {#if isRegister && !registrationEnabled}
          <div class="alert alert-warning shadow-lg mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4v2m0 0v2m0-6V9m6 0a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{$_('auth.register.registrationDisabledWarning')}</span>
          </div>
        {/if}

        {#if error}
          <div class="alert alert-error shadow-lg mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{error}</span>
          </div>
        {/if}

        <div class="form-control">
          <label class="label" for="username">
            <span class="label-text">{$_('auth.login.username')}</span>
          </label>
          <input
            id="username"
            type="text"
            bind:value={username}
            placeholder={$_('auth.login.enterUsername')}
            class="input input-bordered"
            disabled={loading}
            required
          />
        </div>

        <div class="form-control">
          <label class="label" for="password">
            <span class="label-text">{$_('auth.login.password')}</span>
          </label>
          <input
            id="password"
            type="password"
            bind:value={password}
            placeholder={$_('auth.login.enterPassword')}
            class="input input-bordered"
            disabled={loading}
            required
          />
        </div>

        {#if isRegister && registrationPasscodeRequired}
          <div class="form-control">
            <label class="label" for="passcode">
              <span class="label-text">{$_('auth.register.passcode')}</span>
            </label>
            <input
              id="passcode"
              type="text"
              bind:value={passcode}
              placeholder={$_('auth.register.enterPasscode')}
              class="input input-bordered"
              disabled={loading}
              required
            />
          </div>
        {/if}

        <div class="form-control mt-6">
          <button type="submit" class="btn btn-primary" disabled={loading}>
            {#if loading}
              <span class="loading loading-spinner"></span>
              {$_('common.loading')}...
            {:else}
              {isRegister ? $_('auth.register.button') : $_('auth.login.button')}
            {/if}
          </button>
        </div>

        <div class="divider">{$_('auth.login.or')}</div>

        <div class="form-control">
          <a href="/auth/gmgard" class="btn btn-outline gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clip-rule="evenodd" />
            </svg>
            {$_('auth.login.signInWith')}
          </a>
        </div>

        <div class="divider"></div>

        <div class="text-center">
          {#if isRegister}
            <p class="text-sm">{$_('auth.register.hasAccount')}</p>
            <button type="button" class="btn btn-link btn-sm" onclick={toggleMode}>{$_('auth.login.title')}</button>
          {:else}
            {#if registrationEnabled}
              <p class="text-sm">{$_('auth.login.noAccount')}</p>
              <button type="button" class="btn btn-link btn-sm" onclick={toggleMode}>{$_('auth.register.title')}</button>
            {:else}
              <p class="text-sm text-gray-500">{$_('auth.login.registrationDisabled')}</p>
            {/if}
          {/if}
        </div>
      </form>
    </div>
  </div>
</div>
