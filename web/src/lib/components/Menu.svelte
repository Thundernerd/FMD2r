<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label = 'More',
		small = false,
		children
	}: {
		/** The button's text. */
		label?: string;
		small?: boolean;
		/** The actions: `.btn.ghost` buttons and links. */
		children: Snippet;
	} = $props();

	let open = $state(false);
	/** Whether the list lines up with the button's left edge, for want of room to its left. */
	let fromLeft = $state(false);
	let root: HTMLElement | undefined = $state();
	let list: HTMLElement | undefined = $state();

	/** Room the list needs, in px. */
	const ROOM = 240;

	function toggle() {
		open = !open;
		fromLeft = (root?.getBoundingClientRect().right ?? ROOM) < ROOM;
	}

	/** An action picked or a click elsewhere closes the list; the text in it doesn't. */
	function onclick(event: MouseEvent) {
		if (!open || !(event.target instanceof Element)) return;
		const picked = list?.contains(event.target) && event.target.closest('button, a');
		if (picked || !root?.contains(event.target)) open = false;
	}

	function onkeydown(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;
		event.preventDefault();
		open = false;
		root?.querySelector('button')?.focus();
	}
</script>

<svelte:window {onclick} {onkeydown} />

<div class="menu" bind:this={root}>
	<button class="btn" class:sm={small} type="button" aria-expanded={open} onclick={toggle}>
		{label}
		<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>
	</button>
	<div class="list" class:from-left={fromLeft} hidden={!open} bind:this={list}>
		{@render children()}
	</div>
</div>

<style>
	.menu {
		position: relative;
	}
	svg {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}
	.list {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 15;
		width: max-content;
		min-width: 170px;
		max-width: 240px;
		display: flex;
		flex-direction: column;
		padding: var(--sp-1);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.list[hidden] {
		display: none;
	}
	.list.from-left {
		right: auto;
		left: 0;
	}
	.list :global(.btn) {
		justify-content: flex-start;
	}
	.list :global(.btn:hover) {
		background: color-mix(in srgb, var(--fg) 7%, transparent);
	}
</style>
