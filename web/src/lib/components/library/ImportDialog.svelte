<script lang="ts">
	import { onMount } from 'svelte';
	import type { Api } from '#lib/api/client.ts';
	import type { JobState } from '#lib/api/types.ts';
	import ImportFlow from './ImportFlow.svelte';

	let {
		api,
		job,
		onimported,
		onclose
	}: {
		api: Api;
		/** The `import` job, for its progress. */
		job: JobState | undefined;
		/** An import (not a dry run) finished. */
		onimported: () => void;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();

	onMount(() => dialog?.showModal());
</script>

<dialog class="dialog import" bind:this={dialog} aria-labelledby="import-title" {onclose}>
	<header>
		<h2 id="import-title">Import from FMD2</h2>
		<button class="btn ghost sm" type="button" onclick={() => dialog?.close()}>Close</button>
	</header>
	<ImportFlow {api} {job} {onimported} />
</dialog>

<style>
	.import {
		--dialog-w: 640px;
	}
</style>
