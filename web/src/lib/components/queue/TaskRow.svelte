<script lang="ts">
	import Menu from '#lib/components/Menu.svelte';
	import type { Api, TaskAction } from '#lib/api/client.ts';
	import type { TaskState, TaskSummary } from '#lib/api/types.ts';
	import { groupOf, moveWaiting, type QueueStore, type WaitingMove } from '#lib/queue.svelte.ts';
	import { formatRate, percent } from '#lib/queue-format.ts';
	import { seriesHref } from '#lib/series/href.ts';

	let {
		task,
		api,
		queue,
		websites,
		reorderable = false,
		onerror
	}: {
		task: TaskSummary;
		api: Api;
		queue: QueueStore;
		/** Website names by module ID; a task whose module isn't here shows no website. */
		websites: ReadonlyMap<string, string>;
		/** Shows a waiting task's move buttons; off while a filter hides part of the queue. */
		reorderable?: boolean;
		/** An action failed; `message` says which. */
		onerror: (message: string) => void;
	} = $props();

	const STATUS: Record<TaskState, string> = {
		stopped: 'Stopped',
		waiting: 'Waiting',
		preparing: 'Preparing',
		downloading: 'Downloading',
		converting: 'Converting',
		compressing: 'Compressing',
		finished: 'Finished',
		failed: 'Failed',
		disabled: 'Disabled'
	};

	let busy = $state(false);
	let confirming = $state(false);

	const group = $derived(groupOf(task.status));
	// FMD2's rules: start a stopped or failed task, stop a waiting or running one
	// (baseunits/uDownloadsManager.pas:1835-1844, :1900-1920).
	const canStart = $derived(
		task.enabled && (task.status === 'stopped' || task.status === 'failed')
	);
	const canStop = $derived(group === 'downloading' || group === 'waiting');
	const canRedownload = $derived(task.enabled && !task.running && task.status !== 'waiting');
	/** The state, where the group's heading doesn't already say it. */
	const badge = $derived(
		task.status === 'downloading' || task.status === 'waiting' || task.status === 'finished'
			? null
			: STATUS[task.status]
	);
	/** The chapter being downloaded, without its "(1/2)": the count of chapters says that. */
	const chapter = $derived(task.chapters.replace(/ \(\d+\/\d+\)$/, ''));
	/** Whether the task is part-way through a chapter. */
	const midway = $derived(group === 'downloading' || (group === 'stopped' && task.total > 0));
	const hasFiles = $derived(task.chapters_done > 0);
	const website = $derived(websites.get(task.module_id));
	const atEnd = $derived({
		first: queue.waitingIds[0] === task.id,
		last: queue.waitingIds[queue.waitingIds.length - 1] === task.id
	});
	/** Each move, and the end of the waiting tasks where it can't go further. */
	const MOVES: { to: WaitingMove; label: string; icon: string; stopsAt: 'first' | 'last' }[] = [
		{ to: 'top', label: 'Move to top', icon: 'M4 4h8M8 13V7M5 9.5l3-3 3 3', stopsAt: 'first' },
		{ to: 'up', label: 'Move up', icon: 'M8 13V4M4.5 7.5L8 4l3.5 3.5', stopsAt: 'first' },
		{ to: 'down', label: 'Move down', icon: 'M8 3v9M4.5 8.5L8 12l3.5-3.5', stopsAt: 'last' },
		{ to: 'bottom', label: 'Move to bottom', icon: 'M4 12h8M8 3v6M5 6.5l3 3 3-3', stopsAt: 'last' }
	];

	async function run(action: TaskAction) {
		if (busy) return;
		busy = true;
		try {
			queue.upsert(await api.taskAction(task.id, action));
		} catch {
			onerror(`Could not ${action} “${task.title}”.`);
		} finally {
			busy = false;
		}
	}

	async function move(to: WaitingMove) {
		if (busy) return;
		busy = true;
		const ids = moveWaiting(queue.tasks, task.id, to);
		// Shown at once so a quick move on another row builds on this one; the
		// `task.reordered` frame then refreshes every open tab.
		queue.arrange(ids);
		try {
			await api.reorderTasks(ids);
		} catch {
			queue.resync();
			onerror('Could not reorder the queue.');
		} finally {
			busy = false;
		}
	}

	async function remove(files: boolean) {
		if (busy) return;
		busy = true;
		try {
			await api.deleteTask(task.id, files);
			queue.removed(task.id);
		} catch {
			onerror(`Could not delete “${task.title}”.`);
		} finally {
			busy = false;
			confirming = false;
		}
	}
</script>

<li class="task status-{task.status}" aria-label={task.title}>
	<div class="info">
		<div class="head">
			<a class="title" href={seriesHref(task)}>{task.title}</a>
			{#if badge}<span class="state small">{badge}</span>{/if}
		</div>
		<div class="meta small muted">
			{#if midway}<span>{chapter}</span>{/if}
			<span class="num">{task.chapters_done}/{task.chapter_count} chapters</span>
			{#if midway && task.total > 0}
				<span class="num">{task.done}/{task.total} pages</span>
			{/if}
			{#if group === 'downloading'}
				<span class="num">{formatRate(task.bytes_per_sec)}</span>
			{/if}
			{#if website}
				<span>{website}</span>
			{/if}
		</div>
		{#if group === 'downloading'}
			<div
				class="bar"
				role="progressbar"
				aria-label="Pages of the current chapter"
				aria-valuemin={0}
				aria-valuemax={task.total}
				aria-valuenow={task.done}
			>
				<i style:width="{percent(task.done, task.total)}%"></i>
			</div>
		{/if}
		{#if task.error}
			<p class="error small">{task.error}</p>
		{/if}
	</div>
	<div class="actions">
		{#if confirming}
			<span class="confirm" role="group" aria-label="Delete {task.title}">
				<button class="btn sm danger" type="button" disabled={busy} onclick={() => remove(false)}>
					Delete task
				</button>
				<button class="btn sm danger" type="button" disabled={busy} onclick={() => remove(true)}>
					Delete with files
				</button>
				<button class="btn sm ghost" type="button" onclick={() => (confirming = false)}>
					Cancel
				</button>
			</span>
		{:else}
			{#if reorderable && task.status === 'waiting'}
				<span class="moves" role="group" aria-label="Move {task.title}">
					{#each MOVES as { to, label, icon, stopsAt } (to)}
						<button
							class="btn sm ghost move"
							type="button"
							aria-label={label}
							title={label}
							disabled={busy || atEnd[stopsAt]}
							onclick={() => move(to)}
							><svg viewBox="0 0 16 16" aria-hidden="true"><path d={icon} /></svg></button
						>
					{/each}
				</span>
			{/if}
			{#if hasFiles}
				<a class="btn sm" href={api.taskFilesUrl(task.id)} download>Get files</a>
			{/if}
			{#if canStart}
				<button class="btn sm" type="button" disabled={busy} onclick={() => run('start')}>
					{task.status === 'failed' ? 'Retry' : 'Start'}
				</button>
			{/if}
			{#if canStop}
				<button class="btn sm" type="button" disabled={busy} onclick={() => run('stop')}
					>Stop</button
				>
			{/if}
			<Menu small>
				<span class="folder small muted">Saved in <span class="mono">{task.save_to}</span></span>
				{#if canRedownload}
					<button class="btn ghost" type="button" disabled={busy} onclick={() => run('redownload')}>
						Download again
					</button>
				{/if}
				<button
					class="btn ghost"
					type="button"
					disabled={busy}
					onclick={() => run(task.enabled ? 'disable' : 'enable')}
				>
					{task.enabled ? 'Disable' : 'Enable'}
				</button>
				<button class="btn ghost" type="button" disabled={busy} onclick={() => (confirming = true)}>
					Delete…
				</button>
			</Menu>
		{/if}
	</div>
</li>

<style>
	.task {
		display: flex;
		align-items: center;
		gap: var(--sp-2) var(--sp-5);
		padding: var(--sp-3) var(--sp-4);
		min-width: 0;
	}
	.info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
	.head {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
		min-width: 0;
	}
	.title {
		min-width: 0;
		font-weight: 600;
		color: var(--fg);
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title:hover {
		text-decoration: underline;
	}
	.state {
		flex: none;
		color: var(--muted);
	}
	.status-stopped .state,
	.status-disabled .state {
		color: var(--idle);
	}
	.status-failed .state {
		color: var(--bad);
		font-weight: 600;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		column-gap: var(--sp-4);
		row-gap: 2px;
	}
	.folder {
		padding: var(--sp-1) var(--sp-3) var(--sp-2);
		overflow-wrap: anywhere;
	}
	.error {
		margin: 0;
		color: var(--bad);
		overflow-wrap: anywhere;
	}
	.actions,
	.moves,
	.confirm {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--sp-1);
	}
	.actions {
		flex: none;
		gap: var(--sp-2);
	}
	.move {
		padding: 2px 5px;
	}
	.move svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}
	@media (max-width: 860px) {
		.task {
			flex-direction: column;
			align-items: stretch;
		}
	}
	.btn.danger {
		color: var(--bad);
		border-color: var(--bad);
	}
</style>
