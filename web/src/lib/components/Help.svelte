<script lang="ts">
	let {
		id,
		text
	}: {
		/** The explanation's element, for the `aria-describedby` of the control it explains. */
		id?: string;
		text: string;
	} = $props();

	const uid = $props.id();
	const tipId = $derived(id ?? `${uid}-help`);

	/** The widest the tip gets, and how close to the window's edge it may come, in px. */
	const WIDTH = 280;
	const MARGIN = 12;

	let open = $state(false);
	let left = $state(0);
	let top = $state(0);

	/** Shows the tip under its button, within the window whatever it scrolls or clips. */
	function show(event: Event) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		left = Math.max(MARGIN, Math.min(box.left, window.innerWidth - WIDTH - MARGIN));
		top = box.bottom + 4;
		open = true;
	}
	const hide = () => (open = false);
</script>

<svelte:window
	onscrollcapture={hide}
	onkeydown={(e) => {
		if (open && e.key === 'Escape') hide();
	}}
/>

<button
	class="help"
	type="button"
	aria-label="Help"
	aria-describedby={tipId}
	onmouseenter={show}
	onmouseleave={hide}
	onfocus={show}
	onblur={hide}
	onclick={show}>?</button
>
<span
	class="tip"
	class:open
	id={tipId}
	role="tooltip"
	style:left="{left}px"
	style:top="{top}px"
	style:max-width="{WIDTH}px">{text}</span
>

<style>
	.help {
		flex: none;
		width: 18px;
		height: 18px;
		display: inline-grid;
		place-items: center;
		padding: 0;
		border: 1px solid var(--edge);
		border-radius: var(--r-pill);
		background: color-mix(in srgb, var(--fg) 8%, transparent);
		color: var(--muted);
		font: 600 var(--fs-xs) / 1 var(--f-body);
		cursor: help;
	}
	.help:hover {
		color: var(--fg);
	}
	.tip {
		display: none;
		position: fixed;
		z-index: 50;
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--r);
		background: var(--fg);
		color: var(--bg);
		font: 400 var(--fs-sm) / var(--lh) var(--f-body);
		overflow-wrap: anywhere;
	}
	.tip.open {
		display: block;
	}
</style>
