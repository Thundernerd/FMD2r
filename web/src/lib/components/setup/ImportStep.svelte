<script lang="ts">
	import ImportFlow, { type ImportBusy } from '#lib/components/library/ImportFlow.svelte';
	import type { StepProps } from '#lib/setup/steps.ts';

	let { api, store, reloadSettings }: StepProps = $props();

	let open = $state(false);
	let running = $state<ImportBusy>(null);
	let reloading = $state(false);
	let imported = $state(false);

	export function busy(): boolean {
		return running !== null || reloading;
	}

	export function nextLabel(): string {
		return imported ? 'Next' : 'Skip';
	}
</script>

{#if open}
	<ImportFlow
		{api}
		job={store.jobs['import']}
		bind:busy={running}
		onimported={async () => {
			imported = true;
			reloading = true;
			try {
				await reloadSettings();
			} catch {
				// Next's save returns the imported settings too; only the "from FMD2" note is lost.
			} finally {
				reloading = false;
			}
		}}
	/>
{:else}
	<p>
		Coming from Free Manga Downloader 2 (FMD2)? Import its library, downloads, settings and
		accounts. The next steps then start from those.
	</p>
	<div>
		<button class="btn primary" type="button" onclick={() => (open = true)}>Import</button>
	</div>
{/if}

<style>
	p {
		margin: 0;
	}
</style>
