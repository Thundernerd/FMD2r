<script lang="ts">
	import type { QueueStore } from '#lib/queue.svelte.ts';
	import { formatRate, percent } from '#lib/queue-format.ts';

	let { queue }: { queue: QueueStore } = $props();

	/** Downloads listed; the rest are counted. */
	const SHOWN = 2;
	const more = $derived(queue.active.length - SHOWN);
</script>

<section class="dock" aria-label="Download queue">
	<div class="tasks">
		{#each queue.active.slice(0, SHOWN) as task (task.id)}
			<div class="task">
				<div class="task-head small">
					<span class="task-title"><b>{task.title}</b> {task.chapters}</span>
					<span class="num muted">{task.done}/{task.total}</span>
				</div>
				<div class="bar"><i style:width="{percent(task.done, task.total)}%"></i></div>
			</div>
		{/each}
	</div>
	<div class="foot">
		<span class="small muted num rate"
			>{formatRate(queue.rate)}{#if more > 0}<span class="more">{more} more downloading</span
				>{/if}</span
		>
		<a class="btn sm" href="/queue">Open queue</a>
	</div>
</section>

<style>
	/* Phones first: sit above the bottom tab bar and keep to one task line. */
	.dock {
		position: fixed;
		left: var(--sp-2);
		right: var(--sp-2);
		bottom: calc(var(--bottom-nav-h) + var(--safe-bottom) + var(--sp-2));
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-xl);
		box-shadow: var(--shadow);
		z-index: 25;
		padding: var(--sp-2) var(--sp-3);
		display: flex;
		gap: var(--sp-3);
		align-items: center;
	}
	.dock:hover {
		background: var(--surface-2);
	}
	.dock:hover .bar {
		background: var(--surface);
	}
	.tasks {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.task {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.task:not(:first-child) {
		display: none;
	}
	.task-head {
		display: flex;
		gap: var(--sp-2);
	}
	.task-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
	}
	.rate {
		display: none;
	}
	/* The whole dock opens the queue. */
	.foot a::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--r-xl);
	}

	/* A card in the corner, clear of the page's main column. */
	@media (min-width: 861px) {
		.dock {
			left: auto;
			right: var(--sp-5);
			bottom: calc(var(--sp-5) + var(--safe-bottom));
			width: 340px;
			flex-direction: column;
			align-items: stretch;
			padding: var(--sp-3) var(--sp-4);
		}
		.task:not(:first-child) {
			display: flex;
		}
		.rate {
			display: flex;
			gap: var(--sp-3);
		}
	}
</style>
