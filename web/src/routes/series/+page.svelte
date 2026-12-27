<script lang="ts">
	import { page } from '$app/state';
	import { api, events } from '#lib/app.ts';
	import { ApiError } from '#lib/api/client.ts';
	import type { Destination, FavoriteView, OutputFormat, SeriesInfo } from '#lib/api/types.ts';
	import { defaultDestination } from '#lib/destinations/destinations.ts';
	import ChapterList from '#lib/components/series/ChapterList.svelte';
	import DownloadBox from '#lib/components/series/DownloadBox.svelte';
	import FailingNotice from '#lib/components/series/FailingNotice.svelte';
	import SeriesHeader from '#lib/components/series/SeriesHeader.svelte';
	import SeriesLayout from '#lib/components/series/SeriesLayout.svelte';
	import SeenBox from '#lib/components/series/SeenBox.svelte';
	import SeriesSkeleton from '#lib/components/series/SeriesSkeleton.svelte';

	const module = $derived(page.url.searchParams.get('module') ?? '');
	const link = $derived(page.url.searchParams.get('link') ?? '');

	let series = $state<SeriesInfo | null>(null);
	/** The series in the library, as the header loads it. */
	let favorite = $state<FavoriteView | null>(null);
	let error = $state<string | null>(null);
	let website = $state('');
	let selected = $state(new Set<number>());
	let saveTo = $state('');
	let destinations = $state<Destination[]>([]);
	let format = $state<OutputFormat | null>(null);

	$effect(() => {
		const [m, l] = [module, link];
		series = null;
		favorite = null;
		error = null;
		selected = new Set();
		if (!m || !l) {
			error = 'No series given.';
			return;
		}
		let current = true;
		api
			.getSeries(m, l)
			.then((info) => {
				if (current) series = info;
			})
			.catch((e: unknown) => {
				if (current) error = describe(e);
			});
		api
			.listModules()
			.then((modules) => {
				if (current) website = modules.find((x) => x.id === m)?.name ?? m;
			})
			.catch(() => {
				if (current) website = m;
			});
		return () => (current = false);
	});

	// The download box starts on the website's destination, else the default one
	// (`OverrideSaveTo`, mangadownloader/forms/frmMain.pas:5631-5643, after `FillSaveTo`).
	$effect(() => {
		const m = module;
		saveTo = '';
		const website = m
			? api
					.getModuleSettings(m)
					.then((s) => s.save_to)
					.catch(() => '')
			: Promise.resolve('');
		Promise.all([api.getSettings(), website])
			.then(([settings, websiteDir]) => {
				destinations = settings.saveto.destinations;
				const fallback = defaultDestination(destinations)?.path ?? settings.saveto.default_dir;
				saveTo = websiteDir.trim() || fallback;
				format = settings.output.format;
			})
			.catch(() => {});
	});

	/** Shows the marks the server stored, unless another series was opened meanwhile. */
	function marked(of: { module_id: string; link: string }, indices: number[], seen: boolean) {
		if (series?.module_id !== of.module_id || series.link !== of.link) return;
		for (const i of indices) {
			const chapter = series?.chapters[i];
			if (chapter) chapter.downloaded = seen;
		}
	}

	function describe(e: unknown): string {
		if (!(e instanceof ApiError)) return 'Could not reach FMD2r. Try again.';
		if (e.status === 404) return `This series was not found${e.detail ? ` (${e.detail})` : ''}.`;
		if (e.status === 502)
			return `The website could not be reached${e.detail ? `: ${e.detail}` : ''}.`;
		// The server says which website is limiting requests, and what to do.
		if (e.status === 503 && e.detail) return e.detail;
		return `Could not load the series (HTTP ${e.status}).`;
	}
</script>

<svelte:head><title>{series?.title ?? 'Series'} · FMD2r</title></svelte:head>

<div class="page">
	<a class="btn ghost back" href="/">← Library</a>
	<p class="visually-hidden" aria-live="polite">{!error && !series ? 'Loading series…' : ''}</p>
	{#if module && link}
		<FailingNotice {api} {module} {link} check={events.favorites} />
	{/if}
	{#if error}
		<h1>Series</h1>
		<p class="problem" role="alert">{error}</p>
	{:else if !series}
		<SeriesSkeleton />
	{:else}
		<!-- Snippets don't keep the narrowing to non-null. -->
		{@const info = series}
		<SeriesHeader {api} bind:series bind:favorite {website} {saveTo} />
		<SeriesLayout>
			{#snippet list()}
				<ChapterList chapters={info.chapters} bind:selected folder={favorite?.save_to}>
					{#snippet actions()}
						<SeenBox {api} series={info} {selected} onmarked={marked} />
					{/snippet}
				</ChapterList>
			{/snippet}
			{#snippet side()}
				<div class="panel">
					<DownloadBox
						{api}
						series={info}
						{selected}
						bind:saveTo
						{destinations}
						{format}
						onqueued={(task) => events.queue.upsert(task)}
					/>
				</div>
			{/snippet}
		</SeriesLayout>
	{/if}
</div>

<style>
	.back {
		align-self: flex-start;
		/* Its text lines up with the page below it. */
		margin-left: calc(-1 * var(--sp-3));
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-lg);
		padding: var(--sp-4);
	}
	.problem {
		margin: 0;
		padding: var(--sp-3) var(--sp-4);
		border-radius: var(--r-lg);
		background: var(--bad-soft);
		color: var(--bad);
	}
</style>
