<script lang="ts">
	import { ApiError, type Api } from '#lib/api/client.ts';
	import type { JobPhase, JobState } from '#lib/api/types.ts';
	import type { EventStore } from '#lib/events.svelte.ts';

	let { api, store }: { api: Api; store: EventStore } = $props();

	/** Job ids in the server's order; jobs only seen on the event stream follow. */
	let order = $state<string[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	/** Jobs with a run/cancel request in flight. */
	let busy = $state<Record<string, boolean>>({});
	/** Why the last run/cancel request of a job failed. */
	let failures = $state<Record<string, string>>({});

	const jobs = $derived(
		[...order, ...Object.keys(store.jobs).filter((id) => !order.includes(id))].flatMap((id) => {
			const job = store.jobs[id];
			return job ? [job] : [];
		})
	);

	$effect(() => {
		api
			.listJobs()
			.then((list) => {
				store.seed({ jobs: list });
				order = list.map((j) => j.id);
			})
			.catch(() => (error = 'Could not load the jobs.'))
			.finally(() => (loading = false));
	});

	/** The FMD2 import, which only runs with an upload (`POST /api/import`). */
	const UPLOAD_JOB = 'import';
	/** The list updates, which start per module from the Discover page; they can be cancelled here. */
	const LISTS_JOB = 'lists';

	const PHASE: Record<JobPhase, string> = {
		idle: 'Idle',
		running: 'Running',
		done: 'Done',
		failed: 'Failed'
	};

	async function control(job: JobState, action: 'run' | 'cancel') {
		busy[job.id] = true;
		delete failures[job.id];
		// A fast job may report its next state on the event stream before the answer arrives.
		const version = store.jobVersion(job.id);
		try {
			const state = await (action === 'run' ? api.runJob(job.id) : api.cancelJob(job.id));
			store.updateJob(state, version);
		} catch (e) {
			failures[job.id] =
				e instanceof ApiError && e.status === 409
					? action === 'run'
						? 'Already running.'
						: 'Not running any more.'
					: `Could not ${action === 'run' ? 'start' : 'cancel'} the job.`;
		} finally {
			busy[job.id] = false;
		}
	}

	const percent = (job: JobState): number =>
		job.total > 0 ? Math.min(100, Math.round((job.done / job.total) * 100)) : 0;

	const formatWhen = (iso: string): string =>
		new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
</script>

{#if loading && jobs.length === 0}
	<p class="muted">Loading jobs…</p>
{:else if jobs.length === 0}
	<p class="placeholder">There are no background jobs.</p>
{/if}

<ul class="jobs">
	{#each jobs as job (job.id)}
		{@const running = job.state === 'running'}
		<li class="job state-{job.state}" aria-labelledby="job-{job.id}">
			<div class="info">
				<header>
					<h2 id="job-{job.id}">{job.title}</h2>
					{#if running || job.state === 'failed'}
						<span class="state small">{PHASE[job.state]}</span>
					{/if}
				</header>
				{#if running}
					<div class="progress">
						<div
							class="bar"
							role="progressbar"
							aria-label="{job.title} progress"
							aria-valuemin={0}
							aria-valuemax={job.total || undefined}
							aria-valuenow={job.total ? job.done : undefined}
						>
							<i class:indeterminate={!job.total} style:width="{job.total ? percent(job) : 30}%"
							></i>
						</div>
						{#if job.total > 0}
							<span class="small num">{job.done} / {job.total}</span>
						{/if}
					</div>
				{:else if job.last_run || job.next_run}
					<dl class="small muted">
						{#if job.last_run}
							<div>
								<dt>Last run</dt>
								<dd class="num">{formatWhen(job.last_run)}</dd>
							</div>
						{/if}
						{#if job.next_run}
							<div>
								<dt>Next run</dt>
								<dd class="num">{formatWhen(job.next_run)}</dd>
							</div>
						{/if}
					</dl>
				{/if}
				{#if job.last_error}
					<details class="last-error">
						<summary class="small">Last error</summary>
						<pre class="mono">{job.last_error}</pre>
					</details>
				{/if}
				{#if failures[job.id]}
					<p class="error small" role="alert">{failures[job.id]}</p>
				{/if}
			</div>
			{#if running && job.id !== UPLOAD_JOB}
				<button
					class="btn"
					type="button"
					disabled={busy[job.id]}
					onclick={() => control(job, 'cancel')}>Cancel</button
				>
			{:else if job.id === UPLOAD_JOB}
				<a class="btn" href="/">Import from the Library page</a>
			{:else if job.id === LISTS_JOB}
				<a class="btn" href="/discover">Update a list in Discover</a>
			{:else}
				<button
					class="btn"
					type="button"
					disabled={busy[job.id]}
					onclick={() => control(job, 'run')}>Run</button
				>
			{/if}
		</li>
	{/each}
</ul>

{#if error}
	<p class="error small" role="alert">{error}</p>
{/if}

<style>
	.jobs {
		list-style: none;
		margin: 0;
		padding: var(--sp-2) 0;
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
	}
	.jobs:empty {
		display: none;
	}
	.job {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3) var(--sp-5);
		padding: var(--sp-3) var(--sp-4);
	}
	.info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.job .btn {
		flex: none;
	}
	header {
		display: flex;
		align-items: baseline;
		gap: var(--sp-3);
	}
	h2 {
		font: 600 var(--fs-body) / var(--lh) var(--f-body);
	}
	.state {
		color: var(--muted);
	}
	.state-failed .state {
		color: var(--bad);
		font-weight: 600;
	}
	.progress {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		max-width: 420px;
	}
	.progress .bar {
		flex: 1;
	}
	.bar .indeterminate {
		opacity: 0.5;
	}
	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 2px var(--sp-5);
		margin: 0;
	}
	dl div {
		display: flex;
		gap: var(--sp-2);
	}
	dd {
		margin: 0;
	}
	@media (max-width: 600px) {
		.job {
			flex-direction: column;
			align-items: stretch;
		}
	}
	.last-error summary {
		cursor: pointer;
		color: var(--bad);
	}
	.last-error pre {
		white-space: pre-wrap;
		word-break: break-word;
		margin: var(--sp-1) 0 0;
		padding: var(--sp-2);
		background: var(--bad-soft);
		border-radius: var(--r);
	}
	.error {
		margin: 0;
		color: var(--bad);
	}
</style>
