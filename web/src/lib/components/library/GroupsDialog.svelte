<script lang="ts">
	import { onMount } from 'svelte';
	import type { Api } from '#lib/api/client.ts';
	import type { GroupView } from '#lib/api/types.ts';
	import GroupEditor from './GroupEditor.svelte';

	let {
		api,
		counts,
		onchange,
		onclose
	}: {
		api: Api;
		/** Series per group id. */
		counts: Record<number, number>;
		onchange: (groups: GroupView[]) => void;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();

	onMount(() => dialog?.showModal());
</script>

<dialog class="dialog" bind:this={dialog} aria-labelledby="groups-title" {onclose}>
	<header>
		<h2 id="groups-title">Groups</h2>
		<button class="btn ghost sm" type="button" onclick={() => dialog?.close()}>Close</button>
	</header>
	<GroupEditor {api} {counts} {onchange} />
</dialog>

<style>
</style>
