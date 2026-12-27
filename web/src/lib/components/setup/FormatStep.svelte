<script lang="ts">
	import type { MergePatch } from '#lib/api/client.ts';
	import { OUTPUT_FORMATS } from '#lib/settings/sections.ts';
	import type { StepProps } from '#lib/setup/steps.ts';

	let { settings, finish }: StepProps = $props();

	// The step edits a copy of the format, saved on Next.
	// svelte-ignore state_referenced_locally
	let format = $state(settings.output.format);

	export async function save(): Promise<MergePatch> {
		return { output: { format } };
	}
</script>

<fieldset class="formats">
	<legend class="visually-hidden">Save chapters as</legend>
	{#each OUTPUT_FORMATS as choice (choice.value)}
		<label class="format" class:selected={format === choice.value}>
			<input type="radio" name="output-format" value={choice.value} bind:group={format} />
			<span class="text">
				<span class="name">{choice.label}</span>
				<span class="small muted">{choice.description}</span>
			</span>
		</label>
	{/each}
</fieldset>
<p class="small muted">
	PDF quality is in {@render settingsLink('Output', '/settings#section-output')}; image compression
	and conversion in {@render settingsLink('Images', '/settings#section-images')}.
</p>

{#snippet settingsLink(section: string, href: string)}
	<!-- Finishes first, or the unfinished setup would lead straight back here. -->
	<a
		{href}
		onclick={(e) => {
			e.preventDefault();
			finish(href);
		}}>Settings → {section}</a
	>
{/snippet}

<style>
	p {
		margin: 0;
	}
	.formats {
		display: flex;
		flex-direction: column;
		margin: 0 calc(-1 * var(--sp-3));
		padding: 0;
		border: none;
	}
	.format {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--r);
		cursor: pointer;
	}
	.format:hover,
	.format.selected {
		background: var(--surface-2);
	}
	.format input {
		margin: 4px 0 0;
	}
	.text {
		display: flex;
		flex-direction: column;
	}
	.name {
		font-weight: 600;
	}
</style>
