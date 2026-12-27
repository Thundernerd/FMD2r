<script lang="ts">
	import type { Api } from '#lib/api/client.ts';
	import type { About, ToolCheck } from '#lib/api/types.ts';
	import { showInboxItem } from '#lib/inbox.svelte.ts';

	let { api }: { api: Api } = $props();

	let about = $state<About | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			about = await api.about();
		} catch {
			error = 'Could not load the diagnostics.';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});

	const formatBytes = (bytes: number | null | undefined): string => {
		if (bytes == null) return 'not created yet';
		const units = ['B', 'KB', 'MB', 'GB'];
		let value = bytes;
		let unit = 0;
		while (value >= 1024 && unit < units.length - 1) {
			value /= 1024;
			unit++;
		}
		return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
	};

	const formatUptime = (secs: number): string => {
		const d = Math.floor(secs / 86_400);
		const h = Math.floor((secs % 86_400) / 3600);
		const m = Math.floor((secs % 3600) / 60);
		return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m ${secs % 60}s`;
	};

	/** A short verdict for a tool check. */
	const verdict = (tool: ToolCheck): string => {
		if (tool.ok) return 'OK';
		if (tool.detail.includes('not found')) return 'Missing';
		return tool.name === 'FlareSolverr' ? 'Unreachable' : 'Failed';
	};

	function showInInbox(event: MouseEvent, id: string) {
		// Keep the inbox's outside-click handler from closing it again right away.
		event.stopPropagation();
		showInboxItem(id);
	}
</script>

<div class="about">
	<div class="head">
		<h2>Diagnostics</h2>
		<button class="btn sm" type="button" onclick={load} disabled={loading}>
			{loading ? 'Checking…' : 'Check again'}
		</button>
	</div>

	{#if error}
		<p class="error small" role="alert">{error}</p>
	{/if}

	{#if about}
		<table class="table">
			<tbody>
				<tr><th scope="row">Version</th><td class="mono">{about.version}</td></tr>
				<tr>
					<th scope="row">Git revision</th>
					<td class="mono">{about.git_revision ?? 'unknown'}</td>
				</tr>
				<tr>
					<th scope="row">Upstream Lua</th>
					<td class="mono">
						{about.upstream_ref ?? 'not synced'}{about.upstream_sha
							? ` @ ${about.upstream_sha}`
							: ''}
					</td>
				</tr>
				<tr><th scope="row">Modules loaded</th><td class="num">{about.module_count}</td></tr>
				<tr>
					<th scope="row">XPath backend</th>
					<td class="mono">{about.xpath_backend ?? 'unknown'}</td>
				</tr>
				<tr>
					<th scope="row">Data dir</th>
					<td class="mono">{about.data_dir ?? 'unknown'}</td>
				</tr>
				{#each about.databases as db (db.name)}
					<tr>
						<th scope="row">{db.name}</th>
						<td class="num">{formatBytes(db.bytes)}</td>
					</tr>
				{/each}
				<tr><th scope="row">Uptime</th><td class="num">{formatUptime(about.uptime_secs)}</td></tr>
			</tbody>
		</table>

		<h2>Tools</h2>
		<table class="table tools" aria-label="Tools">
			<tbody>
				{#each about.tools as tool (tool.name)}
					<tr class:failed={!tool.ok}>
						<th scope="row" class="mono">{tool.name}</th>
						<td><span class="verdict">{verdict(tool)}</span></td>
						<td class="small detail">{tool.detail}</td>
					</tr>
				{/each}
			</tbody>
		</table>

		{#if about.load_failures.length > 0}
			<h2>Module load failures</h2>
			<ul class="failures">
				{#each about.load_failures as failure (failure.module)}
					<li>
						<b class="mono">{failure.module}</b>
						<span class="small detail">{failure.error}</span>
						{#if failure.inbox_id}
							<button
								class="btn sm"
								type="button"
								onclick={(e) => showInInbox(e, failure.inbox_id ?? '')}>Show in inbox</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{:else if loading}
		<p class="muted">Running checks…</p>
	{/if}

	<h2>Credits</h2>
	<p class="small credits">
		Series formats, statuses and descriptions come from
		<a href="https://mangabaka.org" target="_blank" rel="noreferrer">MangaBaka</a>, under its
		<a href="https://mangabaka.org/about/data-license" target="_blank" rel="noreferrer"
			>data licence (CC BY-NC-SA 4.0)</a
		>. Fields it takes from AniList, MyAnimeList, MangaUpdates and other providers keep those
		providers’ terms.
	</p>
</div>

<style>
	.about {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		max-width: 760px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}
	h2 {
		font-size: var(--fs-lg);
	}
	h2:not(.head h2) {
		margin-top: var(--sp-3);
	}
	.credits {
		margin: 0;
	}
	.table {
		width: 100%;
		border-collapse: collapse;
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
		overflow: hidden;
	}
	th,
	td {
		text-align: left;
		padding: 6px var(--sp-4);
		vertical-align: top;
	}
	tr:first-child > * {
		padding-top: var(--sp-3);
	}
	tr:last-child > * {
		padding-bottom: var(--sp-3);
	}
	tbody th {
		font-weight: 500;
		width: 34%;
	}
	.tools tbody th {
		width: auto;
	}
	.detail {
		overflow-wrap: anywhere;
	}
	.verdict {
		white-space: nowrap;
	}
	tr.failed .verdict {
		color: var(--bad);
		font-weight: 600;
	}
	.failures {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.failures li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
		padding: var(--sp-3) var(--sp-4);
	}
	.failures .detail {
		flex: 1 1 200px;
	}
	.error {
		margin: 0;
		color: var(--bad);
	}
</style>
