<script lang="ts">
	import { goto } from '$app/navigation';
	import type { Api } from '#lib/api/client.ts';
	import { seriesHref } from '#lib/series/href.ts';

	let { api }: { api: Api } = $props();

	const PLACEHOLDER = 'Paste a manga URL';
	/** Where the whole one doesn't fit, as on a small phone with a Log out button or larger text. */
	const SHORT_PLACEHOLDER = 'Paste URL';

	let url = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	/** The field's width, and the width it needs to show the whole placeholder. */
	let width = $state(0);
	let needed = $state(0);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		// People often paste without the scheme (`mangadex.org/title/…`).
		const typed = url.trim();
		const value = typed && !/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? `https://${typed}` : typed;
		if (!value || busy) return;
		busy = true;
		error = null;
		try {
			const series = await api.resolveUrl(value);
			if (!series) {
				error = 'FMD2r doesn’t support this website.';
				return;
			}
			url = '';
			await goto(seriesHref(series));
		} catch {
			error = 'Could not reach FMD2r. Try again.';
		} finally {
			busy = false;
		}
	}
</script>

<form class="add" class:empty={!url} onsubmit={submit}>
	<input
		type="text"
		inputmode="url"
		placeholder={needed > width ? SHORT_PLACEHOLDER : PLACEHOLDER}
		aria-label="Manga URL"
		bind:value={url}
		bind:offsetWidth={width}
		oninput={() => (error = null)}
	/>
	<span class="sizer" aria-hidden="true" bind:offsetWidth={needed}>{PLACEHOLDER}</span>
	<button class="btn" type="submit" disabled={busy}>Add</button>
	{#if error}
		<p class="error" role="alert">{error}</p>
	{/if}
</form>

<style>
	/* One box around the field and its button: the form has the border and the focus ring. */
	.add {
		position: relative;
		flex: 1;
		display: flex;
		align-items: stretch;
		min-height: 32px;
		min-width: 0;
		max-width: 400px;
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--surface);
	}
	.add:has(:focus-visible) {
		outline: var(--focus-w) solid var(--accent);
		outline-offset: 1px;
	}
	input {
		flex: 1;
		min-width: 0;
		padding: 4px 9px;
		border: 0;
		border-radius: inherit;
		background: none;
	}
	/* Never seen: its width is what the placeholder needs, with the field's padding. */
	.sizer {
		position: absolute;
		padding: 0 9px;
		white-space: nowrap;
		visibility: hidden;
		pointer-events: none;
	}
	input:focus-visible,
	.btn:focus-visible {
		outline: none;
	}
	.btn {
		flex: none;
		min-width: 44px;
		min-height: 0;
		padding: 0 11px;
		border: 0;
		border-radius: 0 calc(var(--r) - 1px) calc(var(--r) - 1px) 0;
	}
	/* The ring is around the whole box, so the colour tells the button has the focus. */
	.btn:enabled:hover,
	.btn:focus-visible {
		background: var(--accent);
		color: var(--accent-fg);
	}
	.error {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		margin: 0;
		padding: 6px 10px;
		border-radius: var(--r);
		background: var(--bad-soft);
		color: var(--bad);
		font-size: var(--fs-sm);
		box-shadow: var(--shadow);
		z-index: 30;
	}

	/* Phones: an empty field needs all its width for the placeholder. */
	@media (max-width: 860px) {
		.btn {
			padding: 0 8px;
		}
		.empty .btn {
			display: none;
		}
	}
</style>
