<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page as route } from '$app/state';
	import { api, events } from '#lib/app.ts';
	import SpeedGraph from '#lib/components/queue/SpeedGraph.svelte';
	import TaskRow from '#lib/components/queue/TaskRow.svelte';
	import { filterFromQuery, filterQuery } from '#lib/queue-filter.ts';
	import { GROUPS, type FinishedSort } from '#lib/queue.svelte.ts';
	import { formatRate } from '#lib/queue-format.ts';

	const queue = events.queue;

	/** The page's graph spans five minutes of one sample a second. */
	const SLOTS = 300;
	/** Where this browser remembers the Finished group's order. */
	const FINISHED_SORT_KEY = 'fmd2r.queue.finishedSort';

	/** How long typed text rests before the URL follows it; a picked filter goes there at once. */
	const URL_DELAY_MS = 250;

	let error = $state<string | null>(null);
	let busy = $state(false);
	/** Website names by module ID; empty until the list loads, and if it fails. */
	let websites = $state<ReadonlyMap<string, string>>(new Map());

	$effect(() => {
		// Without the list the rows just leave out the website.
		api
			.listModules()
			.then((modules) => (websites = new Map(modules.map((m) => [m.id, m.name]))))
			.catch(() => {});
	});

	// The filter follows the URL, so a reload or a shared link opens the same view; without one there,
	// the filter of the last visit still applies.
	const initial = filterFromQuery(route.url.searchParams);
	if (filterQuery(initial)) queue.filter = initial;
	$effect(() => {
		const next = filterQuery(queue.filter);
		const shown = untrack(() => route.url.search.replace(/^\?/, ''));
		if (next === shown) return;
		const typing = queue.filter.text !== untrack(() => route.url.searchParams.get('text') ?? '');
		const timer = setTimeout(
			() => void goto(next ? `/queue?${next}` : '/queue', { replaceState: true, reset: false }),
			typing ? URL_DELAY_MS : 0
		);
		return () => clearTimeout(timer);
	});

	afterNavigate((navigation) => {
		// A link to the Queue while on it (the nav bar's) applies its filter.
		const [from, to] = [navigation.from?.url, navigation.to?.url];
		if (navigation.type === 'goto' || !to) return;
		if (from?.pathname !== '/queue' || to.pathname !== '/queue') return;
		const next = filterFromQuery(to.searchParams);
		if (filterQuery(next) !== filterQuery(queue.filter)) queue.filter = next;
	});

	/** While downloads are paused, how often the page refetches the queue to see them resume. */
	const PAUSED_REFRESH_MS = 60_000;

	// The schedule may have changed on the Settings page, which sends no task frame.
	$effect(() => queue.resync());

	$effect(() => {
		// The window can open without any task to start, so no frame says so.
		if (!queue.pausedUntil) return;
		const timer = setInterval(() => queue.resync(), PAUSED_REFRESH_MS);
		return () => clearInterval(timer);
	});

	function readFinishedSort(): FinishedSort {
		try {
			const saved = localStorage.getItem(FINISHED_SORT_KEY);
			if (saved === 'newest' || saved === 'oldest') return saved;
		} catch {
			// Unavailable: the default.
		}
		return 'newest';
	}

	queue.finishedSort = readFinishedSort();

	function toggleFinishedSort() {
		const sort: FinishedSort = queue.finishedSort === 'newest' ? 'oldest' : 'newest';
		queue.finishedSort = sort;
		try {
			localStorage.setItem(FINISHED_SORT_KEY, sort);
		} catch {
			// Sorted this way for this visit only.
		}
	}

	async function bulk(what: string, call: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = null;
		try {
			await call();
			queue.resync();
		} catch {
			error = `Could not ${what}.`;
		} finally {
			busy = false;
		}
	}

	const total = $derived(queue.matching.length);
	const groups = $derived(queue.groups.filter((g) => g.tasks.length > 0));
	const filtering = $derived(
		queue.filter.text !== '' ||
			queue.filter.status !== 'all' ||
			queue.filter.from !== '' ||
			queue.filter.to !== ''
	);

	function clearFilter() {
		queue.filter = { text: '', status: 'all', from: '', to: '' };
	}
</script>

<svelte:head><title>Queue · FMD2r</title></svelte:head>

<div class="page">
	<div class="title-row">
		<h1>Queue</h1>
		<div class="toolbar">
			<button
				class="btn"
				type="button"
				disabled={busy}
				onclick={() => bulk('start all tasks', api.startAllTasks)}>Start all</button
			>
			<button
				class="btn"
				type="button"
				disabled={busy}
				onclick={() => bulk('stop all tasks', api.stopAllTasks)}>Stop all</button
			>
		</div>
	</div>

	{#if queue.active.length > 0}
		<section class="speed" aria-label="Download speed">
			<b class="num rate">{formatRate(queue.rate)}</b>
			<div class="speed-graph">
				<SpeedGraph samples={queue.history} slots={SLOTS} label="Download speed, last 5 minutes" />
			</div>
		</section>
	{/if}

	<div class="filters" role="search" aria-label="Filter tasks">
		<input
			class="input text"
			type="search"
			placeholder="Filter by title, website or chapter"
			aria-label="Filter text"
			bind:value={queue.filter.text}
		/>
		<div class="chips" role="group" aria-label="Status">
			<button
				class="chip"
				type="button"
				aria-pressed={queue.filter.status === 'all'}
				onclick={() => (queue.filter.status = 'all')}
			>
				All <span class="num">{total}</span>
			</button>
			{#each GROUPS as group (group.key)}
				<button
					class="chip"
					type="button"
					aria-pressed={queue.filter.status === group.key}
					onclick={() => (queue.filter.status = group.key)}
				>
					{group.label} <span class="num">{queue.counts[group.key]}</span>
				</button>
			{/each}
		</div>
		<div class="dates">
			<label class="date">
				<span class="small muted">From</span>
				<input class="input" type="date" bind:value={queue.filter.from} />
			</label>
			<label class="date">
				<span class="small muted">To</span>
				<input class="input" type="date" bind:value={queue.filter.to} />
			</label>
			{#if filtering}
				<button class="btn sm ghost" type="button" onclick={clearFilter}>Clear filter</button>
			{/if}
		</div>
	</div>

	{#if error}
		<p class="problem small" role="alert">{error}</p>
	{/if}

	{#if queue.pausedUntil}
		<p class="paused small" role="status">Downloads are paused until {queue.pausedUntil}</p>
	{/if}

	{#if queue.tasks.length === 0}
		<p class="muted">Chapters you download from a series page show here until you remove them.</p>
	{:else if total === 0 || groups.length === 0}
		<p class="muted">No tasks match.</p>
	{:else}
		{#each groups as group (group.key)}
			<section class="group" aria-labelledby="group-{group.key}">
				<div class="group-head">
					<h2 id="group-{group.key}">
						{group.label}
					</h2>
					{#if group.key === 'finished'}
						<button
							class="btn sm ghost"
							type="button"
							aria-label="Sort finished tasks"
							onclick={toggleFinishedSort}
							>{queue.finishedSort === 'newest' ? 'Newest first' : 'Oldest first'}</button
						>
						<button
							class="btn sm ghost"
							type="button"
							disabled={busy}
							onclick={() => bulk('remove the finished tasks', api.removeFinishedTasks)}
							>Remove finished</button
						>
					{:else if group.key === 'waiting' && filtering}
						<!-- "Up" among filtered rows is ambiguous. -->
						<span class="small muted">Clear the filter to reorder.</span>
					{/if}
				</div>
				<ul class="tasks">
					{#each group.tasks as task (task.id)}
						<TaskRow
							{task}
							{api}
							{queue}
							{websites}
							reorderable={!filtering}
							onerror={(message) => (error = message)}
						/>
					{/each}
				</ul>
			</section>
		{/each}
	{/if}
</div>

<style>
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
	}
	.title-row h1 {
		font-size: var(--fs-h1);
		letter-spacing: -0.02em;
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.speed {
		display: flex;
		align-items: center;
		gap: var(--sp-5);
	}
	.rate {
		flex: none;
		/* Holds still while the digits change. */
		min-width: 5.5em;
		font: 700 var(--fs-xl) / 1.2 var(--f-display);
	}
	.speed-graph {
		flex: 1;
		min-width: 0;
		height: 48px;
	}
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.text {
		width: 100%;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}
	.dates {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2) var(--sp-3);
	}
	.date {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.problem {
		margin: 0;
		padding: 6px 10px;
		border-radius: var(--r);
		background: var(--bad-soft);
		color: var(--bad);
	}
	.paused {
		margin: 0;
		padding: 6px 10px;
		border-radius: var(--r);
		background: var(--warn-soft);
		color: var(--warn);
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
	}
	.group h2 {
		flex: 1;
		font-size: var(--fs-lg);
	}
	.tasks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		padding: var(--sp-1) 0;
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
	}

	@media (max-width: 860px) {
		/* The two dates line up under each other. */
		.date span {
			width: 3em;
		}
	}
	@media (min-width: 861px) {
		.filters {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--sp-3);
		}
		.text {
			flex: 1 1 240px;
			width: auto;
		}
	}
</style>
