<script lang="ts">
	import type { Api, MergePatch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/client.ts';
	import type { Settings } from '#lib/api/types.ts';
	import type { EventStore } from '#lib/events.svelte.ts';
	import { getPath, isObject } from '#lib/settings/draft.svelte.ts';
	import type { SetupStep, StepExports } from '#lib/setup/steps.ts';

	let {
		api,
		store,
		steps: allSteps,
		onfinish
	}: {
		api: Api;
		/** The server's live events, for the steps. */
		store: EventStore;
		/** Every step, including those this server may leave out (see `SetupStep.shows`). */
		steps: SetupStep[];
		/** Setup is saved and marked completed; open `to` (`/` from the last step's Finish). */
		onfinish: (to: string) => void;
	} = $props();

	let settings = $state<Settings | null>(null);
	let loadError = $state<string | null>(null);
	let index = $state(0);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let current = $state<StepExports | undefined>();
	/** The settings paths an FMD2 import during this setup changed. */
	let fromFmd2 = $state<string[]>([]);
	/** The steps this server needs; fixed once loaded, so finishing a step can't hide it. */
	let steps = $state.raw<SetupStep[]>([]);

	const step = $derived(steps[index]);
	const last = $derived(index === steps.length - 1);
	const ready = $derived(current?.ready?.() ?? true);
	const busy = $derived(saving || (current?.busy?.() ?? false));
	const startsFromFmd2 = $derived(step?.paths?.some((p) => fromFmd2.includes(p)) ?? false);
	const nextLabel = $derived(current?.nextLabel?.() ?? 'Next');
	const ended = $derived(current?.ended?.() ?? false);

	$effect(() => {
		Promise.all([api.getSettings(), api.health()])
			.then(([loaded, health]) => {
				steps = allSteps.filter((s) => s.shows?.(health) ?? true);
				// Resumes where it was left, or at the next step when that one no longer shows; a
				// finished setup starts over.
				const left = allSteps.findIndex((s) => s.id === loaded.general.setup_step);
				index = Math.max(
					steps.findIndex((s) => allSteps.indexOf(s) >= left),
					0
				);
				settings = loaded;
			})
			.catch((e: unknown) => (loadError = message(e)));
	});

	function message(e: unknown): string {
		if (e instanceof ApiError && e.detail) return e.detail;
		return e instanceof Error ? e.message : String(e);
	}

	/** Reloads the settings an FMD2 import changed, noting which of the steps' settings changed. */
	async function reloadSettings() {
		const before = settings;
		const after = await api.getSettings();
		const same = (path: string) =>
			JSON.stringify(getPath(before, path)) === JSON.stringify(getPath(after, path));
		const changed = steps.flatMap((s) => s.paths ?? []).filter((p) => !same(p));
		fromFmd2 = [...new Set([...fromFmd2, ...changed])];
		settings = after;
	}

	function go(to: number) {
		index = to;
		saveError = null;
	}

	/** `patch` with `general` merged with the wizard's own fields. */
	function withGeneral(patch: MergePatch | void, general: MergePatch): MergePatch {
		const base = patch ?? {};
		const own = isObject(base['general']) ? base['general'] : {};
		return { ...base, general: { ...own, ...general } };
	}

	/** Saves the step, then moves to the next one, or with `to` finishes and opens that. */
	async function advance(to?: string) {
		saving = true;
		saveError = null;
		try {
			const patch = await current?.save?.();
			const next = to === undefined ? steps[index + 1] : undefined;
			settings = await api.patchSettings(
				next
					? withGeneral(patch, { setup_step: next.id })
					: withGeneral(patch, { setup_completed: true, setup_step: '' })
			);
			if (next) go(index + 1);
			else onfinish(to ?? '/');
		} catch (e) {
			saveError = message(e);
		} finally {
			saving = false;
		}
	}
</script>

<div class="wizard">
	{#if loadError}
		<p class="error" role="alert">Could not load the settings: {loadError}</p>
	{:else if settings && step}
		<nav class="steps" aria-label="Setup steps">
			<span class="small muted num">Step {index + 1} of {steps.length}</span>
			<ol>
				{#each steps as s, i (s.id)}
					<li
						class:reached={i <= index}
						title={s.title}
						aria-current={i === index ? 'step' : undefined}
					>
						<span class="visually-hidden">{s.title}</span>
					</li>
				{/each}
			</ol>
		</nav>

		<section class="card step" aria-labelledby="setup-step-title">
			<h2 id="setup-step-title">{step.title}</h2>
			{#if startsFromFmd2}
				<p class="small muted">These start from your FMD2 settings.</p>
			{/if}
			{#key step.id}
				<step.component
					bind:this={current}
					{api}
					{store}
					{settings}
					finish={advance}
					{reloadSettings}
				/>
			{/key}
			{#if saveError}
				<p class="error" role="alert">{saveError}</p>
			{/if}
		</section>

		{#if !ended}
			<div class="actions">
				{#if index > 0}
					<button class="btn" type="button" disabled={busy} onclick={() => go(index - 1)}>
						Back
					</button>
				{/if}
				<button
					class="btn primary"
					type="button"
					disabled={!ready || busy}
					onclick={() => advance()}
				>
					{last ? 'Finish' : nextLabel}
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.wizard {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.steps {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}
	/* A bar with a piece per step. */
	.steps ol {
		flex: 1;
		display: flex;
		gap: 3px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.steps li {
		position: relative;
		flex: 1;
		height: 6px;
		background: var(--surface-2);
	}
	.steps li.reached {
		background: var(--accent);
	}
	.steps li:first-child {
		border-radius: var(--r-pill) 0 0 var(--r-pill);
	}
	.steps li:last-child {
		border-radius: 0 var(--r-pill) var(--r-pill) 0;
	}
	.step {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-xl);
		padding: var(--sp-5);
	}
	.step h2 {
		margin: 0;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--sp-2);
	}
	.error {
		color: var(--bad);
		margin: 0;
	}
</style>
