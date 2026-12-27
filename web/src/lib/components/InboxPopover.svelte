<script lang="ts">
	import type { Api } from '#lib/api/client.ts';
	import type { InboxItem } from '#lib/api/types.ts';
	import type { EventStore } from '#lib/events.svelte.ts';
	import { inboxUi } from '#lib/inbox.svelte.ts';

	let { api, store }: { api: Api; store: EventStore } = $props();

	let pop: HTMLElement | undefined = $state();
	let error = $state<string | null>(null);
	let root: HTMLElement | undefined = $state();

	const formatTime = (iso: string): string =>
		new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });

	/** Runs `request`, then applies its result to the store, or shows `failure` when it fails. */
	async function act(request: () => Promise<void>, apply: () => void, failure: string) {
		error = null;
		try {
			await request();
			apply();
		} catch {
			error = failure;
		}
	}

	const markRead = (item: InboxItem) =>
		act(
			() => api.markRead(item.id),
			() => store.markRead(item.id),
			'Could not mark the item read.'
		);
	const remove = (item: InboxItem) =>
		act(
			() => api.deleteInboxItem(item.id),
			() => store.remove(item.id),
			'Could not delete the item.'
		);
	const markAllRead = () =>
		act(
			() => api.markAllRead(),
			() => store.markAllRead(),
			'Could not mark the inbox read.'
		);
	const clearRead = () =>
		act(
			() => api.clearReadInbox(),
			() => store.removeRead(),
			'Could not clear the read items.'
		);

	function close() {
		inboxUi.open = false;
		inboxUi.focus = null;
	}

	function onWindowClick(event: MouseEvent) {
		if (inboxUi.open && root && event.target instanceof Node && !root.contains(event.target)) {
			close();
		}
	}

	function onKeydown(event: KeyboardEvent) {
		if (inboxUi.open && event.key === 'Escape') close();
	}

	// Bring the item another page pointed at into view.
	$effect(() => {
		if (!inboxUi.open || !inboxUi.focus || !pop) return;
		pop.querySelector('.focused')?.scrollIntoView({ block: 'nearest' });
	});
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKeydown} />

<div class="inbox" bind:this={root}>
	<button
		class="bell"
		type="button"
		aria-expanded={inboxUi.open}
		aria-haspopup="dialog"
		onclick={() => (inboxUi.open ? close() : (inboxUi.open = true))}
	>
		Inbox
		{#if store.unread > 0}
			<b class="badge" aria-label="{store.unread} unread">{store.unread}</b>
		{/if}
	</button>

	{#if inboxUi.open}
		<div class="pop scrolls" role="dialog" aria-label="Inbox" bind:this={pop}>
			<div class="actions">
				<h2>Inbox</h2>
				<button
					class="btn sm ghost"
					type="button"
					disabled={store.unread === 0}
					onclick={markAllRead}
				>
					Mark all read
				</button>
				<button
					class="btn sm ghost"
					type="button"
					disabled={store.unread === store.inbox.length}
					onclick={clearRead}
				>
					Clear read
				</button>
			</div>
			{#if store.inbox.length === 0}
				<p class="empty muted">New chapters, failed downloads and other notices show up here.</p>
			{:else}
				<ul>
					{#each store.inbox as item (item.id)}
						<li
							class="item kind-{item.kind}"
							class:unread={!item.read}
							class:focused={item.id === inboxUi.focus}
						>
							<div class="head">
								<b class="title">{item.title}</b>
								<span class="small muted">{formatTime(item.created_at)}</span>
							</div>
							<div class="body small">
								{#each item.body.split(/\r?\n/) as line, i (i)}
									<div class="line">{line}</div>
								{/each}
							</div>
							<div class="item-actions">
								{#if !item.read}
									<button class="btn sm ghost" type="button" onclick={() => markRead(item)}>
										Mark read
									</button>
								{/if}
								<button class="btn sm ghost" type="button" onclick={() => remove(item)}
									>Delete</button
								>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
			{#if error}
				<p class="error small" role="alert">{error}</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.inbox {
		position: relative;
		flex: none;
	}
	.bell {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-height: 32px;
		border: 1px solid var(--edge);
		background: none;
		border-radius: var(--r);
		padding: 4px 10px;
		font-weight: 500;
	}
	.bell:hover,
	.bell[aria-expanded='true'] {
		background: var(--surface-2);
	}
	.badge {
		background: var(--accent);
		color: var(--accent-fg);
		border-radius: var(--r-pill);
		font-size: var(--fs-xs);
		padding: 1px 6px;
	}
	.pop {
		position: absolute;
		right: 0;
		top: calc(100% + 10px);
		width: 420px;
		max-width: calc(100vw - 32px);
		max-height: 70vh;
		overflow: auto;
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-xl);
		box-shadow: var(--shadow);
		z-index: 30;
		padding: var(--sp-3);
	}
	/* Narrow phones: placed from the top bar's edge, so it stays on screen beside a Log out button. */
	@media (max-width: 560px) {
		.inbox {
			position: static;
		}
		.pop {
			right: var(--sp-4);
			top: 52px;
		}
	}
	.item-actions {
		display: flex;
		gap: var(--sp-1);
		/* Lines the buttons' text up with the item's. */
		margin-left: -8px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		padding: 0 0 var(--sp-2) var(--sp-2);
	}
	h2 {
		flex: 1;
		font-size: var(--fs-lg);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.item {
		padding: var(--sp-3) var(--sp-2);
		border-radius: var(--r);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.item.focused {
		background: var(--accent-soft);
	}
	.item:not(.unread) {
		color: var(--muted);
	}
	.kind-error .title {
		color: var(--bad);
	}
	.kind-warn .title {
		color: var(--warn);
	}
	.head {
		display: flex;
		gap: var(--sp-2);
		align-items: baseline;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	/* Keep a stack trace's indentation, and wrap long lines instead of overflowing. */
	.line {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		min-height: 1lh;
	}
	.empty,
	.error {
		margin: 0;
		padding: 10px;
	}
	.error {
		color: var(--bad);
	}
</style>
