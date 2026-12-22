<script lang="ts">
  import { onMount } from 'svelte';
  import { showMessage } from '#lib/context/app.svelte.js';
  import { formatTimeAgo } from '#lib/stores/jobs.svelte.js';
  import {
    connectPlexServer,
    disconnectPlexServer,
    getPlexStatus,
    getUsers,
    linkPlexUser,
    syncPlex,
    unlinkPlexUser
  } from '#lib/api/client.js';
  import type { PlexStatus, UserSummary } from '#lib/types.js';

  let status = $state<PlexStatus | null>(null);
  let users = $state<UserSummary[]>([]);
  let loading = $state(true);
  let busy = $state(false);
  let baseUrl = $state('');
  let token = $state('');
  let choice = $state<Record<string, string>>({});
  let pins = $state<Record<string, string>>({});

  const linkFor = (userId: string) => status?.links.find((l) => l.user_id === userId);
  const plexUser = (id: string) => status?.plex_users.find((u) => String(u.id) === id);
  const userName = (u: UserSummary) => u.display_name || u.email;
  const webhookUrl = $derived(
    status?.server ? `${window.location.origin}${status.server.webhook_path}` : ''
  );

  onMount(load);

  async function load() {
    loading = true;
    try {
      [status, users] = await Promise.all([getPlexStatus(), getUsers()]);
      for (const u of users) choice[u.id] = suggest(u);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to load Plex settings');
    } finally {
      loading = false;
    }
  }

  // Pre-select the linked account, else a Plex user whose name matches the profile's.
  function suggest(u: UserSummary): string {
    const linked = linkFor(u.id);
    if (linked) return String(linked.plex_user_id);
    const name = userName(u).toLowerCase();
    const match = status?.plex_users.find((p) => p.title.toLowerCase() === name);
    return match ? String(match.id) : '';
  }

  async function run(action: () => Promise<unknown>, done: string) {
    busy = true;
    try {
      await action();
      await load();
      showMessage(done);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Plex request failed');
    } finally {
      busy = false;
    }
  }

  const connect = () =>
    run(async () => {
      await connectPlexServer(baseUrl, token);
      token = '';
    }, 'Plex server connected');

  const disconnect = () => {
    if (!confirm('Disconnect Plex? Every profile link is removed.')) return;
    run(disconnectPlexServer, 'Plex disconnected');
  };

  const link = (u: UserSummary) =>
    run(
      async () => {
        await linkPlexUser(u.id, Number(choice[u.id]), pins[u.id]);
        pins[u.id] = '';
      },
      `${userName(u)} linked`
    );

  const unlink = (u: UserSummary) => run(() => unlinkPlexUser(u.id), `${userName(u)} unlinked`);

  const copyWebhook = async () => {
    await navigator.clipboard.writeText(webhookUrl);
    showMessage('Webhook URL copied');
  };
</script>

<div class="plex-section">
  <div class="section-header">
    <h2>Plex</h2>
  </div>
  <p class="muted description">
    Keeps watched status and resume positions in step between each profile and its Plex account,
    both ways. Titles are matched by file path, then by TMDB, IMDb or TVDB id.
  </p>

  {#if loading}
    <div class="card muted">Loading…</div>
  {:else if !status?.server}
    <div class="card form">
      <label>
        Server URL
        <input type="url" bind:value={baseUrl} placeholder="http://10.0.0.6:32400" />
      </label>
      <label>
        Owner's Plex token
        <input type="password" bind:value={token} placeholder="X-Plex-Token" />
      </label>
      <div>
        <button
          class="btn small"
          type="button"
          onclick={connect}
          disabled={busy || !baseUrl || !token}
        >
          Connect
        </button>
      </div>
    </div>
  {:else}
    <div class="card">
      <div class="row">
        <div>
          <div class="strong">{status.server.base_url}</div>
          <div class="muted small">Server {status.server.machine_id}</div>
        </div>
        <div class="actions">
          <button
            class="btn alt small"
            type="button"
            onclick={() => run(syncPlex, 'Plex sync started')}
            disabled={busy}
          >
            Sync now
          </button>
          <button class="btn alt small danger" type="button" onclick={disconnect} disabled={busy}>
            Disconnect
          </button>
        </div>
      </div>
      <div class="webhook">
        <span class="muted small">
          Webhook for instant updates — add it under Plex → Settings → Webhooks:
        </span>
        <div class="row">
          <code>{webhookUrl}</code>
          <button class="btn alt small" type="button" onclick={copyWebhook}>Copy</button>
        </div>
      </div>
      {#if status.plex_users_error}
        <div class="error small">Could not list Plex users: {status.plex_users_error}</div>
      {/if}
    </div>

    <div class="card links">
      {#each users as u (u.id)}
        {const linked = $derived(linkFor(u.id))}
        {const picked = $derived(plexUser(choice[u.id] ?? ''))}
        <div class="link-row">
          <div class="who">
            <div class="strong">{userName(u)}</div>
            {#if linked}
              <div class="muted small">
                {linked.last_error
                  ? linked.last_error
                  : linked.last_synced_at
                    ? `synced ${formatTimeAgo(linked.last_synced_at)}`
                    : 'waiting for first sync'}
              </div>
            {/if}
          </div>
          <select bind:value={choice[u.id]} disabled={busy}>
            <option value="">Not linked</option>
            {#each status.plex_users as p (p.id)}
              <option value={String(p.id)}>{p.title}{p.admin ? ' (owner)' : ''}</option>
            {/each}
          </select>
          {#if picked?.protected && !picked.admin && String(linked?.plex_user_id) !== choice[u.id]}
            <input
              class="pin"
              type="password"
              inputmode="numeric"
              placeholder="PIN"
              bind:value={pins[u.id]}
            />
          {/if}
          {#if choice[u.id] && String(linked?.plex_user_id) !== choice[u.id]}
            <button class="btn small" type="button" onclick={() => link(u)} disabled={busy}>
              Link
            </button>
          {:else if linked && !choice[u.id]}
            <button
              class="btn alt small danger"
              type="button"
              onclick={() => unlink(u)}
              disabled={busy}
            >
              Unlink
            </button>
          {:else if linked}
            <span class="linked small">Linked</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .plex-section {
    display: grid;
    gap: 16px;
    margin-top: 24px;
  }

  .section-header h2 {
    margin: 0;
    font-size: 18px;
  }

  .description {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
  }

  .card {
    background: var(--card);
    border: 1px solid var(--ring);
    border-radius: 14px;
    padding: 16px;
    display: grid;
    gap: 12px;
  }

  .form label {
    display: grid;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
  }

  input,
  select {
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--ring);
    background: transparent;
    color: var(--ink);
    font-size: 13px;
  }

  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }

  .actions {
    display: flex;
    gap: 6px;
  }

  .webhook {
    display: grid;
    gap: 6px;
  }

  code {
    font-size: 12px;
    word-break: break-all;
  }

  .link-row {
    display: grid;
    grid-template-columns: 1fr 180px 90px auto;
    align-items: center;
    gap: 8px;
  }

  .pin {
    width: 90px;
  }

  .strong {
    font-weight: 600;
    font-size: 14px;
  }

  .small {
    font-size: 12px;
  }

  .linked {
    color: #22c55e;
  }

  .error {
    color: var(--danger);
  }

  .btn {
    padding: 8px 16px;
    border-radius: 12px;
    border: none;
    background: var(--accent);
    color: white;
    font-weight: 600;
    font-size: 13px;
    cursor: pointer;
  }

  .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .btn.alt {
    background: var(--card);
    border: 1px solid var(--ring);
    color: var(--ink);
  }

  .btn.small {
    padding: 6px 10px;
    font-size: 12px;
  }

  .btn.danger {
    color: var(--danger, #ef4444);
  }

  @media (max-width: 768px) {
    .link-row {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
