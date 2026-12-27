<script lang="ts">
	import type { FacetValue } from '#lib/api/types.ts';
	import { cycle, type Tri } from '#lib/discover/filters.ts';

	let {
		genres,
		states = $bindable(),
		label = 'Genres',
		heading = true
	}: {
		/** The genres of the titles the search matches, with their counts. */
		genres: FacetValue[];
		states: Record<string, Tri>;
		/** What the chips are called: Discover's genres, the Library's tags. */
		label?: string;
		/** Whether the label shows above the chips. */
		heading?: boolean;
	} = $props();

	/** The facet genres, plus chosen genres the current facets no longer hold. */
	const chips = $derived([
		...genres,
		...Object.keys(states)
			.filter((g) => states[g] !== 'ignore' && !genres.some((f) => f.value === g))
			.map((value) => ({ value, count: 0 }))
	]);
	const active = $derived(Object.values(states).some((s) => s !== 'ignore'));

	/** Chips shown before "Show more"; chosen ones always show. */
	const FEW = 20;
	let all = $state(false);
	const shown = $derived(
		all ? chips : chips.filter((c, i) => i < FEW || (states[c.value] ?? 'ignore') !== 'ignore')
	);

	const LABEL: Record<Tri, string> = {
		ignore: 'ignored',
		include: 'included',
		exclude: 'excluded'
	};

	function toggle(genre: string) {
		const next = cycle(states[genre] ?? 'ignore');
		const rest = Object.fromEntries(Object.entries(states).filter(([g]) => g !== genre));
		states = next === 'ignore' ? rest : { ...rest, [genre]: next };
	}
</script>

<div class="genres">
	{#if heading}
		<span class="label">{label}</span>
	{/if}
	{#if chips.length}
		<div class="chips" role="group" aria-label={label}>
			{#each shown as genre (genre.value)}
				{@const state = states[genre.value] ?? 'ignore'}
				<button
					class="tri {state}"
					type="button"
					aria-label="{genre.value}: {LABEL[state]}"
					title="Click to include, again to exclude, again to ignore"
					onclick={() => toggle(genre.value)}
				>
					{#if state === 'include'}+{:else if state === 'exclude'}−{/if}{genre.value}
					<span class="count num">{genre.count}</span>
				</button>
			{/each}
			{#if shown.length < chips.length}
				<button class="btn ghost sm" type="button" onclick={() => (all = true)}>Show more</button>
			{/if}
			{#if active}
				<button class="btn ghost sm" type="button" onclick={() => (states = {})}
					>Clear {label.toLowerCase()}</button
				>
			{/if}
		</div>
	{:else}
		<p class="small muted">No {label.toLowerCase()} listed.</p>
	{/if}
</div>

<style>
	.genres {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.tri {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		border: 1px solid var(--edge);
		border-radius: var(--r-pill);
		padding: 2px 9px;
		font-size: var(--fs-sm);
		background: color-mix(in srgb, var(--fg) 7%, transparent);
	}
	.tri:hover {
		background: color-mix(in srgb, var(--fg) 12%, transparent);
	}
	.tri.include {
		background: var(--ok-soft);
		color: var(--ok);
		border-color: transparent;
	}
	.tri.exclude {
		background: var(--bad-soft);
		color: var(--bad);
		border-color: transparent;
		text-decoration: line-through;
	}
	.count {
		color: var(--muted);
		font-size: var(--fs-xs);
	}
	p {
		margin: 0;
	}
</style>
