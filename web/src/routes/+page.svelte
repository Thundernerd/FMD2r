<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page as route } from '$app/state';
	import { api, events } from '#lib/app.ts';
	import { ApiError } from '#lib/api/client.ts';
	import type { FavoriteView, FavoritesEvent, GroupView, SeriesStatus } from '#lib/api/types.ts';
	import {
		CHIPS,
		SORTS,
		chipCounts,
		facets,
		filterFavorites,
		isFailing,
		libraryFiltersFromQuery,
		libraryQuery,
		websites,
		type LibraryFilters
	} from '#lib/library/filters.ts';
	import { sections, type Section } from '#lib/library/sections.ts';
	import { FORMAT, UNKNOWN } from '#lib/discover/filters.ts';
	import {
		inLibrary,
		selectShown,
		selectionLabel,
		toggle as toggleSelected
	} from '#lib/library/selection.ts';
	import { seriesHref } from '#lib/series/href.ts';
	import Menu from '#lib/components/Menu.svelte';
	import CoverThumb from '#lib/components/CoverThumb.svelte';
	import GenreChips from '#lib/components/discover/GenreChips.svelte';
	import ImportDialog from '#lib/components/library/ImportDialog.svelte';
	import GroupsDialog from '#lib/components/library/GroupsDialog.svelte';
	import BulkGroupDialog from '#lib/components/library/BulkGroupDialog.svelte';
	import BulkFolderDialog from '#lib/components/library/BulkFolderDialog.svelte';
	import type { BulkChange } from '#lib/api/types.ts';

	/** Where this browser keeps whether "Ungrouped" is folded; groups keep theirs on the server. */
	const UNGROUPED_KEY = 'fmd2r.library.ungrouped-collapsed';

	/** The background job behind "Check now" and "Check missing" (`GET /api/jobs/favorites`). */
	const JOB = 'favorites';

	/** How long a search rests before the URL follows it; a picked filter goes there at once. */
	const URL_DELAY_MS = 250;

	const STATUS: Record<SeriesStatus, string> = {
		ongoing: 'Ongoing',
		completed: 'Completed',
		hiatus: 'On hiatus',
		cancelled: 'Cancelled',
		unknown: 'Status unknown'
	};

	let favorites = $state<FavoriteView[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	// The filters start from the URL, so a reload, a shared link or Back opens the same view.
	let filters = $state<LibraryFilters>(libraryFiltersFromQuery(route.url.searchParams));
	let tagsOpen = $state(false);
	/** The kind of check being started, until the job says it runs. */
	let starting = $state<FavoritesEvent['mode'] | null>(null);
	let checkError = $state<string | null>(null);
	let importing = $state(false);
	let groups = $state<GroupView[]>([]);
	let editingGroups = $state(false);
	let foldError = $state<string | null>(null);
	let ungroupedCollapsed = $state(readUngroupedCollapsed());
	/** Whether cards select series instead of opening them. */
	let selecting = $state(false);
	/** Favorite ids; kept while filters hide them. */
	let selected = $state<Set<number>>(new Set());
	let bulkBusy = $state(false);
	let bulkError = $state<string | null>(null);
	let bulkNote = $state<string | null>(null);
	/** The bulk action waiting in a dialog or for confirmation. */
	let bulkAction = $state<'group' | 'folder' | 'remove' | null>(null);

	const shown = $derived(filterFavorites(favorites, filters));
	const counts = $derived(chipCounts(favorites));
	const sites = $derived(websites(favorites));
	const libraryFacets = $derived(facets(favorites));
	/** Whether a tag is included or excluded; its chips stay while it is, even with no tags left. */
	const tagFilter = $derived(Object.values(filters.tags).some((s) => s !== 'ignore'));
	/** The status chips worth showing: those with series, and the one in use. */
	const chips = $derived(
		CHIPS.filter((c) => c.id === 'all' || counts[c.id] > 0 || c.id === filters.chip)
	);
	/** The formats in the library, plus a chosen one it no longer holds. */
	const formats = $derived(
		filters.format && !libraryFacets.formats.some((f) => f.value === filters.format)
			? [...libraryFacets.formats, { value: filters.format, count: 0 }]
			: libraryFacets.formats
	);
	/** With no groups, the grid is not split. */
	const shownSections = $derived(
		groups.length > 0
			? sections(favorites, groups, filters).map((s) =>
					s.group ? s : { ...s, collapsed: ungroupedCollapsed }
				)
			: null
	);
	const groupCounts = $derived(
		favorites.reduce<Record<number, number>>((counts, f) => {
			if (f.group_id != null) counts[f.group_id] = (counts[f.group_id] ?? 0) + 1;
			return counts;
		}, {})
	);
	/** The cards on screen: those in folded sections are hidden too. */
	const visible = $derived(
		shownSections ? shownSections.filter((s) => !s.collapsed).flatMap((s) => s.favorites) : shown
	);
	const selectedLabel = $derived(selectionLabel(selected, visible));
	/** Paused series in the selection, which "Check now" and "Check missing" skip. */
	const selectedPaused = $derived(favorites.filter((f) => selected.has(f.id) && !f.enabled).length);
	const job = $derived(events.jobs[JOB]);
	const checking = $derived(starting !== null || job?.state === 'running');
	/**
	 * What the running check looks for: the latest event's mode while that run goes on, else a
	 * new-chapter check, as the schedule runs, until its first event says.
	 */
	const runningEvent = $derived(
		events.favorites?.kind === 'started' || events.favorites?.kind === 'progress'
			? events.favorites
			: null
	);
	const checkMode = $derived(starting ?? runningEvent?.mode ?? 'new');

	/** Shows the filters in the URL, replacing its history entry so Back leaves the Library. */
	$effect(() => {
		const next = libraryQuery(filters);
		const shown = untrack(() => route.url.search.replace(/^\?/, ''));
		if (next === shown) return;
		const typing = filters.q.trim() !== untrack(() => route.url.searchParams.get('q') ?? '');
		const timer = setTimeout(
			() => void goto(next ? `/?${next}` : '/', { replaceState: true, reset: false }),
			typing ? URL_DELAY_MS : 0
		);
		return () => clearTimeout(timer);
	});

	afterNavigate((navigation) => {
		// A link to the Library while on it (such as the nav bar's) applies its filters.
		const url = navigation.to?.url;
		if (navigation.type === 'goto' || url?.pathname !== '/') return;
		const next = libraryFiltersFromQuery(url.searchParams);
		if (libraryQuery(next) !== libraryQuery(filters)) filters = next;
	});

	/** `unknown` is the series without a MangaBaka match; a format `FORMAT` lacks shows as is. */
	function formatLabel(format: string): string {
		return format === UNKNOWN ? 'Unknown' : (FORMAT[format] ?? format);
	}

	function readUngroupedCollapsed(): boolean {
		try {
			return localStorage.getItem(UNGROUPED_KEY) === 'true';
		} catch {
			return false;
		}
	}

	function load(): Promise<void> {
		// Without its groups, the library still shows, as one grid.
		return Promise.all([api.listFavorites(), api.listGroups().catch(() => [])])
			.then(([list, groupList]) => {
				favorites = list;
				groups = groupList;
				error = null;
				// Removed series leave the selection.
				selected = inLibrary(selected, list);
			})
			.catch(() => {
				error = 'Could not load the library.';
			})
			.finally(() => (loading = false));
	}
	$effect(() => {
		load();
	});

	// The job's state on arrival, so a check already going shows its progress.
	$effect(() => {
		api
			.listJobs()
			.then((list) => events.seed({ jobs: list }))
			.catch(() => {});
	});

	// A check that ended changed the favorites: reload them.
	let lastEnd: unknown = null;
	$effect(() => {
		const event = events.favorites;
		if (!event || event.kind === 'started' || event.kind === 'progress' || event === lastEnd) {
			return;
		}
		lastEnd = event;
		load();
	});

	/** Why a check did not start. */
	function checkFailure(e: unknown): string {
		return e instanceof ApiError && e.status === 409
			? 'A check is already running.'
			: e instanceof ApiError && e.status === 503
				? 'The new-chapter check is not running on this server.'
				: 'Could not start the check.';
	}

	/** Checks every enabled favorite for new or missing chapters. */
	async function checkAll(mode: FavoritesEvent['mode']) {
		starting = mode;
		checkError = null;
		try {
			await (mode === 'new' ? api.checkFavorites() : api.checkFavoritesMissing());
		} catch (e) {
			checkError = checkFailure(e);
		} finally {
			starting = null;
		}
	}

	/** Folds or unfolds a section; a group's fold state is saved for every device. */
	async function toggle(section: Section) {
		const collapsed = !section.collapsed;
		if (!section.group) {
			ungroupedCollapsed = collapsed;
			try {
				localStorage.setItem(UNGROUPED_KEY, String(collapsed));
			} catch {
				// Folded for this visit only.
			}
			return;
		}
		const { id } = section.group;
		foldError = null;
		try {
			// Folded once saved, so the section shows what every device will see.
			const saved = await api.updateGroup(id, { collapsed });
			groups = groups.map((g) => (g.id === id ? saved : g));
		} catch {
			foldError = `Could not save whether ${section.name} is folded.`;
		}
	}

	function startSelecting() {
		selecting = true;
		bulkError = null;
		bulkNote = null;
	}

	/** Leaves selection mode, clearing the selection. */
	function stopSelecting() {
		selecting = false;
		selected = new Set();
		bulkAction = null;
		bulkError = null;
		bulkNote = null;
	}

	function onkeydown(event: KeyboardEvent) {
		// An open dialog closes on its own Esc; the bar's confirmation cancels first.
		if (event.key !== 'Escape' || !selecting || event.defaultPrevented) return;
		if (document.querySelector('dialog[open]')) return;
		if (bulkAction === 'remove') bulkAction = null;
		else stopSelecting();
	}

	/** Applies `change` to the selection, then reloads the library; rejects when it fails. */
	async function applyBulk(change: Omit<BulkChange, 'ids'>) {
		bulkBusy = true;
		bulkError = null;
		bulkNote = null;
		try {
			await api.bulkUpdateFavorites({ ids: [...selected], ...change });
		} finally {
			bulkBusy = false;
		}
		await load();
	}

	/** Runs an action from the bar, saying so when it fails. */
	async function bulk(change: Omit<BulkChange, 'ids'>, failed: string) {
		try {
			await applyBulk(change);
		} catch {
			bulkError = failed;
		} finally {
			// The bar shows the outcome in place of the confirmation.
			if (change.remove) bulkAction = null;
		}
	}

	/** Checks the selection for new or missing chapters; paused series are skipped. */
	async function checkSelected(mode: FavoritesEvent['mode']) {
		bulkBusy = true;
		bulkError = null;
		bulkNote = null;
		const ids = [...selected];
		try {
			await (mode === 'new' ? api.checkFavorites(ids) : api.checkFavoritesMissing(ids));
			if (selectedPaused > 0) {
				bulkNote = `Checking; the ${selectedPaused} paused series ${selectedPaused === 1 ? 'is' : 'are'} skipped.`;
			}
		} catch (e) {
			bulkError = checkFailure(e);
		} finally {
			bulkBusy = false;
		}
	}

	async function cancel() {
		try {
			await api.cancelJob(JOB);
		} catch {
			checkError = 'Could not cancel the check.';
		}
	}
</script>

<svelte:head><title>Library · FMD2r</title></svelte:head>

{#snippet grid(list: FavoriteView[], label: string)}
	<ul class="grid" aria-label={label}>
		{#each list as favorite (favorite.id)}
			<li>
				{#if selecting}
					<button
						class="card selectable"
						class:disabled={!favorite.enabled}
						class:selected={selected.has(favorite.id)}
						type="button"
						role="checkbox"
						aria-checked={selected.has(favorite.id)}
						aria-label={favorite.display_title}
						onclick={() => (selected = toggleSelected(selected, favorite.id))}
					>
						{@render card(favorite)}
						<span class="tick" aria-hidden="true">{selected.has(favorite.id) ? '✓' : ''}</span>
					</button>
				{:else}
					<a class="card" class:disabled={!favorite.enabled} href={seriesHref(favorite)}>
						{@render card(favorite)}
					</a>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet card(favorite: FavoriteView)}
	<span class="art">
		<!-- A check can replace the series cover with the website's: start that one afresh. -->
		<span class="cover">
			{#key favorite.cover_url}
				<CoverThumb src={favorite.cover_url} title={favorite.display_title} />
			{/key}
		</span>
		{#if favorite.new_chapters > 0}
			<span class="badge num" aria-label="{favorite.new_chapters} new chapters"
				>+{favorite.new_chapters}</span
			>
		{/if}
		{#if !favorite.enabled}
			<span class="badge state" title="Not checked for new chapters">Paused</span>
		{:else if isFailing(favorite)}
			<span class="badge state failing" title="The website hasn't answered its last checks"
				>Not found</span
			>
		{/if}
	</span>
	<!-- The website's own title, when MangaBaka's shows instead. -->
	<span class="t" title={favorite.display_title === favorite.title ? undefined : favorite.title}
		>{favorite.display_title}</span
	>
	<span class="facts small muted" title={STATUS[favorite.status]}>
		<span>{favorite.website}</span>
		<!-- 0 until its first check: no count to show. -->
		{#if favorite.current_chapter > 0}
			<span class="num">{favorite.current_chapter} chapters</span>
		{/if}
	</span>
{/snippet}

<div class="page">
	<div class="head">
		<h1>Library</h1>
		<div class="check">
			{#if checking}
				<div
					class="bar"
					role="progressbar"
					aria-label="Check progress"
					aria-valuemin={0}
					aria-valuemax={job?.total || undefined}
					aria-valuenow={job?.total ? job.done : undefined}
				>
					<i style:width="{job?.total ? Math.round((job.done / job.total) * 100) : 30}%"></i>
				</div>
				<span class="small muted num" role="status">
					{checkMode === 'missing' ? 'Checking for missing chapters' : 'Checking'}{job?.total
						? ` ${job.done}/${job.total}`
						: '…'}
				</span>
				<button class="btn ghost" type="button" onclick={cancel}>Cancel</button>
			{:else}
				<button class="btn primary" type="button" onclick={() => checkAll('new')}>Check now</button>
			{/if}
			{#if selecting}
				<button
					class="btn"
					type="button"
					onclick={() => (selected = selectShown(selected, visible))}>Select all</button
				>
				<button class="btn" type="button" onclick={stopSelecting}>Done</button>
			{:else}
				<button class="btn" type="button" onclick={startSelecting}>Select</button>
			{/if}
			<Menu>
				<button
					class="btn ghost"
					type="button"
					disabled={checking}
					title="Looks for chapters missing from each series’ folder; they lose their seen mark"
					onclick={() => checkAll('missing')}>Check missing</button
				>
				<button class="btn ghost" type="button" onclick={() => (editingGroups = true)}
					>Groups…</button
				>
				<button class="btn ghost" type="button" onclick={() => (importing = true)}
					>Import from FMD2</button
				>
			</Menu>
		</div>
	</div>
	{#if checkError}
		<p class="bad" role="alert">{checkError}</p>
	{/if}
	{#if importing}
		<ImportDialog
			{api}
			job={events.jobs['import']}
			onimported={load}
			onclose={() => (importing = false)}
		/>
	{/if}
	{#if foldError}
		<p class="bad" role="alert">{foldError}</p>
	{/if}
	{#if editingGroups}
		<GroupsDialog
			{api}
			counts={groupCounts}
			onchange={(list) => {
				groups = list;
				// A deleted group's series are ungrouped now.
				load();
			}}
			onclose={() => (editingGroups = false)}
		/>
	{/if}

	{#if favorites.length > 0}
		<div class="filters">
			<div class="toolbar">
				<input
					class="input search"
					type="search"
					placeholder="Search the library"
					aria-label="Search the library"
					bind:value={filters.q}
				/>
				{#if sites.length > 1}
					<select class="input" aria-label="Website" bind:value={filters.website}>
						<option value="">All websites</option>
						{#each sites as site (site.id)}
							<option value={site.id}>{site.name}</option>
						{/each}
					</select>
				{/if}
				{#if formats.length > 1}
					<select class="input" aria-label="Format" bind:value={filters.format}>
						<option value="">Any format</option>
						{#each formats as format (format.value)}
							<option value={format.value}>{formatLabel(format.value)} ({format.count})</option>
						{/each}
					</select>
				{/if}
				<select class="input" aria-label="Sort" bind:value={filters.sort}>
					{#each SORTS as sort (sort.id)}
						<option value={sort.id}>{sort.label}</option>
					{/each}
				</select>
			</div>
			<div class="chips">
				<div class="chips" role="group" aria-label="Show">
					{#each chips as chip (chip.id)}
						<button
							class="chip"
							type="button"
							aria-pressed={filters.chip === chip.id}
							onclick={() => (filters.chip = chip.id)}
							>{chip.label} <span class="count num">{counts[chip.id]}</span></button
						>
					{/each}
				</div>
				{#if libraryFacets.tags.length > 0 || tagFilter}
					<button
						class="btn sm ghost"
						type="button"
						aria-expanded={tagsOpen || tagFilter}
						disabled={tagFilter}
						title={tagFilter ? 'Clear the tags to hide them' : undefined}
						onclick={() => (tagsOpen = !tagsOpen)}
						>{tagsOpen || tagFilter ? 'Hide tags' : 'Filter by tag'}</button
					>
				{/if}
			</div>
			{#if (tagsOpen && libraryFacets.tags.length > 0) || tagFilter}
				<GenreChips
					genres={libraryFacets.tags}
					bind:states={filters.tags}
					label="Tags"
					heading={false}
				/>
			{/if}
		</div>
	{/if}

	{#if error}
		<p class="bad" role="alert">{error}</p>
	{:else if loading}
		<p class="muted">Loading the library…</p>
	{:else if favorites.length === 0}
		<p class="muted empty">
			Series you add here are checked for new chapters. Paste a series URL above, or
			<a href="/discover">find one in Discover</a>.
		</p>
	{:else if shown.length === 0}
		<p class="muted empty">No series match.</p>
	{:else if shownSections}
		{#each shownSections as section (section.group?.id ?? 'ungrouped')}
			{@const id = `section-${section.group?.id ?? 'ungrouped'}`}
			<section class="section">
				<h2>
					<button
						class="section-head"
						type="button"
						aria-expanded={!section.collapsed}
						aria-controls={id}
						onclick={() => toggle(section)}
					>
						<svg
							class="chevron"
							class:folded={section.collapsed}
							viewBox="0 0 12 12"
							aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg
						>
						{section.name} <span class="num muted">{section.favorites.length}</span>
					</button>
					{#if selecting && !section.collapsed}
						<button
							class="btn sm ghost"
							type="button"
							aria-label="Select all in {section.name}"
							onclick={() => (selected = selectShown(selected, section.favorites))}
							>Select all</button
						>
					{/if}
				</h2>
				<div {id} hidden={section.collapsed}>
					{@render grid(section.favorites, section.name)}
				</div>
			</section>
		{/each}
	{:else}
		{@render grid(shown, 'Series')}
	{/if}

	{#if selecting && selected.size > 0}
		<div class="bulk-bar" role="region" aria-label="Selected series">
			{#if bulkAction === 'remove'}
				<span class="grow small" role="alert"
					>Remove {selected.size} series from the library? Downloaded chapters stay recorded.</span
				>
				<button
					class="btn sm primary"
					type="button"
					disabled={bulkBusy}
					onclick={() => bulk({ remove: true }, 'Could not remove the series.')}>Remove</button
				>
				<button class="btn sm ghost" type="button" onclick={() => (bulkAction = null)}
					>Cancel</button
				>
			{:else}
				<span class="grow small num" role="status" aria-label="Selection">
					{selectedLabel}
					{#if bulkError}
						<span class="bad">{bulkError}</span>
					{:else if bulkNote}
						<span class="muted">{bulkNote}</span>
					{:else if selectedPaused > 0}
						<span class="muted">A check skips the paused ones.</span>
					{/if}
				</span>
				<div class="bulk-actions">
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						onclick={() => bulk({ enabled: false }, 'Could not pause the series.')}>Pause</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						onclick={() => bulk({ enabled: true }, 'Could not resume the series.')}>Resume</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						onclick={() => (bulkAction = 'group')}>Group…</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						onclick={() => (bulkAction = 'folder')}>Download folder…</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						title="Looks for new chapters of the selected series"
						onclick={() => checkSelected('new')}>Check now</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						title="Looks for chapters missing from the series’ folders; they lose their seen mark"
						onclick={() => checkSelected('missing')}>Check missing</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						title="Marks the chapters found by their last check seen, without downloading them"
						onclick={() => bulk({ mark_seen: true }, 'Could not mark the series seen.')}
						>Mark all seen</button
					>
					<button
						class="btn sm"
						type="button"
						disabled={bulkBusy}
						onclick={() => (bulkAction = 'remove')}>Remove…</button
					>
				</div>
			{/if}
		</div>
	{/if}
	{#if bulkAction === 'group'}
		<BulkGroupDialog
			{api}
			count={selected.size}
			onpick={(group_id) => applyBulk({ group_id })}
			onclose={() => (bulkAction = null)}
		/>
	{:else if bulkAction === 'folder'}
		<BulkFolderDialog
			{api}
			count={selected.size}
			onpick={applyBulk}
			onclose={() => (bulkAction = null)}
		/>
	{/if}
</div>

<svelte:window {onkeydown} />

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}
	.head h1 {
		font-size: var(--fs-h1);
		letter-spacing: -0.02em;
	}
	.check {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}
	.bar {
		width: 120px;
		height: 6px;
		border-radius: var(--r-pill);
		background: var(--surface-2);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.3s;
	}
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.toolbar {
		display: flex;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}
	.toolbar select {
		flex: 0 1 auto;
	}
	.search {
		flex: 1 1 240px;
	}
	.chips {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.count {
		opacity: 0.7;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 20px 16px;
	}
	.section {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.section h2 {
		margin: 0;
		font-size: var(--fs-lg);
	}
	.section-head {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 700;
		padding: 2px 0;
		cursor: pointer;
	}
	.chevron {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.5;
	}
	.chevron.folded {
		transform: rotate(-90deg);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: inherit;
		text-decoration: none;
	}
	.card.selectable {
		position: relative;
		width: 100%;
		border: 2px solid transparent;
		border-radius: var(--r-lg);
		background: none;
		padding: 4px;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	.card.selected {
		border-color: var(--accent);
		background: var(--surface-2);
	}
	.tick {
		position: absolute;
		top: 10px;
		left: 10px;
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		border: 2px solid var(--accent);
		border-radius: var(--r-pill);
		background: var(--surface);
		color: var(--accent-fg);
		font-weight: 700;
	}
	.card.selected .tick {
		background: var(--accent);
	}
	.section h2 {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	/* Where the queue dock sits, as the Settings page's save bar. */
	.bulk-bar {
		position: fixed;
		left: var(--sp-2);
		right: var(--sp-2);
		bottom: calc(var(--bottom-nav-h) + var(--safe-bottom) + var(--sp-2));
		z-index: 30;
		max-width: 900px;
		margin: 0 auto;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: var(--r-xl);
		box-shadow: var(--shadow);
		padding: var(--sp-2) var(--sp-3);
	}
	/* The bar takes the queue dock's place while series are selected. */
	:global(body:has(.bulk-bar) .dock) {
		display: none;
	}
	.bulk-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.grow {
		flex: 1 1 200px;
		min-width: 0;
	}
	@media (min-width: 861px) {
		.bulk-bar {
			left: var(--sp-4);
			right: var(--sp-4);
			bottom: calc(var(--sp-4) + var(--safe-bottom));
			padding: 10px 14px;
		}
	}
	.cover {
		display: block;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		column-gap: 10px;
	}
	.card.disabled .cover {
		opacity: 0.5;
	}
	.art {
		position: relative;
		display: block;
	}
	.badge {
		position: absolute;
		top: 6px;
		right: 6px;
		border-radius: var(--r-pill);
		padding: 1px 8px;
		font-size: var(--fs-sm);
		font-weight: 700;
		background: var(--accent);
		color: var(--accent-fg);
	}
	.badge.state {
		top: auto;
		right: auto;
		bottom: 6px;
		left: 6px;
		background: var(--idle-soft);
		color: var(--idle);
	}
	.badge.failing {
		background: var(--surface);
		color: var(--bad);
	}
	.t {
		font-weight: 600;
		font-size: var(--fs-card);
		line-height: 1.25;
	}
	.empty,
	p {
		margin: 0;
	}
	.bad {
		color: var(--bad);
	}
	@media (max-width: 860px) {
		/* The selects go under the search box, each wide enough for its longest option. */
		.search {
			flex-basis: 100%;
		}
		.toolbar select {
			flex: 1 1 auto;
		}
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
		}
	}
</style>
