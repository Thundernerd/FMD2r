import type { EventSourceLike } from '#lib/events.svelte.ts';
import { createMockFavorites } from './mock-favorites';
import { mockImportReport, mockImportedSettings } from './mock-import';
import { createMockLists } from './mock-lists';
import { createMockMetadata } from './mock-metadata';
import { Invalid, createMockSettings } from './mock-settings';
import type { paths } from './schema';
import type {
	About,
	AccountInfo,
	AccountRequest,
	BulkChange,
	ComicServerTestRequest,
	FavoritePatch,
	GroupPatch,
	InboxItem,
	JobState,
	LogLevel,
	LogLine,
	ModuleSummary,
	NewTask,
	RelocateRequest,
	RenamePreviewRequest,
	RuleView,
	SaveFolderRequest,
	SeenChange,
	SeriesInfo,
	SeriesRef,
	TaskDetail,
	TaskOrder,
	TaskState,
	TaskSummary
} from './types';
import type { TaskAction } from './client';
import { groupOf } from '#lib/queue.svelte.ts';
import { isObject } from '#lib/settings/draft.svelte.ts';

type ResolveBody = paths['/api/resolve']['post']['requestBody']['content']['application/json'];

// In-memory stand-in for fmd-server, used when VITE_API_MOCK=true (see README.md).

const seedInbox = (): InboxItem[] => [
	{
		id: 'new-chapters',
		kind: 'warn',
		title: 'New chapters for 3 favorites',
		body: 'Kagurabachi (+2), Omniscient Reader’s Viewpoint (+3), Sakamoto Days (+8). Auto-download is off.',
		created_at: '2026-10-08T09:12:00Z',
		read: false
	},
	{
		id: 'module-updates',
		kind: 'info',
		title: '14 module updates ready',
		body: 'Updates apply live. Modules in use by a running download switch over when that download finishes.',
		created_at: '2026-10-08T08:00:00Z',
		read: false
	},
	{
		id: 'batoto-host-api',
		kind: 'error',
		title: 'Bato.to module needs a newer FMD2r',
		body: 'Module 3.1.2 calls fmd.net.ResolveRedirect, which this build does not provide. Bato.to is paused until FMD2r is updated.',
		created_at: '2026-10-07T21:00:00Z',
		read: false
	},
	{
		id: 'list-missing',
		kind: 'info',
		title: 'Bato.to has no manga list yet',
		body: 'Get a ready-made list or build it from the website (slow).',
		created_at: '2026-10-07T20:00:00Z',
		read: true
	}
];

const DAY_MS = 86_400_000;

const TASK_ACTIONS: readonly string[] = [
	'start',
	'stop',
	'redownload',
	'enable',
	'disable'
] satisfies TaskAction[];
const isTaskAction = (action: string): action is TaskAction => TASK_ACTIONS.includes(action);

/** A queued task as fmd-server lists it; `chapter_count` chapters, `chapters_done` of them done. */
const mockTask = (
	over: Partial<TaskSummary> & Pick<TaskSummary, 'id' | 'title' | 'status' | 'chapter_count'>,
	now: number
): TaskSummary => ({
	module_id: 'mangadex',
	link: `/title/mock-${over.id}`,
	save_to: `/data/downloads/${over.title}`,
	enabled: over.status !== 'disabled',
	running: over.status === 'downloading',
	error: null,
	chapters: '',
	chapters_done: 0,
	current_chapter: over.chapters_done ?? 0,
	done: 0,
	total: 20,
	bytes_per_sec: 0,
	date_added: new Date(now - over.id * DAY_MS).toISOString(),
	date_last_downloaded: null,
	...over
});

const seedTasks = (now: number): TaskSummary[] =>
	[
		mockTask(
			{
				id: 1,
				title: 'Kagurabachi',
				status: 'downloading',
				chapter_count: 2,
				done: 12,
				total: 19,
				bytes_per_sec: 1_800_000
			},
			now
		),
		mockTask(
			{
				id: 2,
				title: 'Omniscient Reader’s Viewpoint',
				status: 'downloading',
				chapter_count: 3,
				chapters_done: 1,
				done: 5,
				total: 40,
				bytes_per_sec: 2_600_000
			},
			now
		),
		mockTask({ id: 3, title: 'Blue Lock', status: 'waiting', chapter_count: 40 }, now),
		mockTask(
			{
				id: 4,
				title: 'The Apothecary Diaries',
				status: 'failed',
				chapter_count: 16,
				chapters_done: 7,
				done: 14,
				total: 31,
				error: 'HTTP 403 from the image host after 3 retries'
			},
			now
		),
		mockTask({ id: 5, title: 'Sakamoto Days', status: 'stopped', chapter_count: 8 }, now),
		mockTask(
			{
				id: 6,
				title: 'Frieren',
				status: 'finished',
				chapter_count: 4,
				chapters_done: 4,
				done: 18,
				total: 18,
				date_last_downloaded: new Date(now - 2 * DAY_MS).toISOString()
			},
			now
		),
		mockTask(
			{
				id: 7,
				title: 'Dandadan',
				module_id: 'comick',
				status: 'finished',
				chapter_count: 1,
				chapters_done: 1,
				done: 22,
				total: 22,
				date_last_downloaded: new Date(now - 30 * DAY_MS).toISOString()
			},
			now
		)
	].map((t) => ({ ...t, chapters: chapterLabel(t) }));

/** The chapter a task is at, as fmd-server labels it. */
const chapterLabel = (task: TaskSummary): string => {
	const index = Math.min(task.current_chapter, task.chapter_count - 1);
	const name = `Chapter ${index + 1}`;
	return task.chapter_count > 1 ? `${name} (${index + 1}/${task.chapter_count})` : name;
};

const HOUR_MS = 3_600_000;

const seedJobs = (now: number): JobState[] => [
	{
		id: 'favorites',
		title: 'Check favorites',
		state: 'done',
		done: 8,
		total: 8,
		last_run: new Date(now - 2 * 60_000).toISOString(),
		next_run: new Date(now + HOUR_MS).toISOString(),
		last_error: null
	},
	{
		id: 'lists',
		title: 'Update lists',
		state: 'idle',
		done: 0,
		total: 0,
		last_run: new Date(now - 20 * HOUR_MS).toISOString(),
		next_run: new Date(now + 4 * HOUR_MS).toISOString(),
		last_error: null
	},
	{
		id: 'modules',
		title: 'Update modules',
		state: 'failed',
		done: 212,
		total: 665,
		last_run: new Date(now - 3 * HOUR_MS).toISOString(),
		next_run: new Date(now + 21 * HOUR_MS).toISOString(),
		last_error:
			'GitHub API: HTTP 403 rate limit exceeded\nRetry after 2026-10-08T10:00:00Z (X-RateLimit-Reset).'
	}
];

/** How many items a mock job run works through. */
const JOB_RUN_SIZE: Record<string, number> = { lists: 40, modules: 665 };

const seedAbout = (): About => ({
	version: '0.1.0',
	git_revision: '2780af1e7ede',
	upstream_ref: 'master',
	upstream_sha: '4f2c9e1b7a30',
	module_count: 665,
	load_failures: [
		{
			module: 'Batoto.lua',
			error: "attempt to call a nil value (field 'ResolveRedirect')",
			inbox_id: 'batoto-host-api'
		}
	],
	xpath_backend: 'native',
	data_dir: '/data',
	databases: [
		{ name: 'app.db', bytes: 2_412_544 },
		{ name: 'lists.db', bytes: 318_767_104 }
	],
	uptime_secs: 93_784,
	tools: [
		{ name: 'python3', ok: true, detail: 'Python 3.12.3' },
		{ name: 'node', ok: true, detail: 'v22.4.0' },
		{ name: 'magick', ok: false, detail: 'not found on PATH' },
		{ name: 'FlareSolverr', ok: false, detail: 'localhost:8191: Connection refused (os error 111)' }
	]
});

/** Hosts the mock pretends to have modules for (by module ID); anything else resolves to a 404. */
const MODULES: Record<string, string> = {
	'mangadex.org': 'mangadex',
	'comick.io': 'comick',
	'bato.to': 'batoto',
	'www.webtoons.com': 'webtoons'
};

/** Series the mock knows, by link; `chapters` of them, the first `downloaded` seen. */
const SERIES: Record<
	string,
	Omit<SeriesInfo, 'module_id' | 'link' | 'url' | 'chapters' | 'mangabaka_match'> & {
		count: number;
		downloaded: number;
	}
> = {
	'/title/abc123/frieren': {
		title: 'Frieren',
		alt_titles: "Sousou no Frieren, Frieren: Beyond Journey's End",
		authors: 'Kanehito Yamada',
		artists: 'Tsukasa Abe',
		genres: ['Adventure', 'Drama', 'Fantasy', 'Shounen'],
		status: 'ongoing',
		summary:
			'The demon king is dead and the hero party has gone home. Frieren, the elf mage who outlives them all, sets out to understand the people she travelled with.\r\nDecades later, she retraces their journey with a new apprentice, visiting the places they saved and the graves of the friends she barely got to know.\r\nAlong the way she learns what a short human life is worth, and why her companions bothered to spend theirs with her.',
		summary_from_mangabaka: false,
		format: 'manga',
		year: 2020,
		cover_url: null,
		in_library: true,
		count: 142,
		downloaded: 138
	},
	'/title/sd/sakamoto-days': {
		title: 'Sakamoto Days',
		alt_titles: '',
		authors: 'Yuto Suzuki',
		artists: 'Yuto Suzuki',
		genres: ['Action', 'Comedy', 'Shounen'],
		status: 'unknown',
		summary: 'A retired hitman runs a corner shop, and his past keeps walking in.',
		summary_from_mangabaka: false,
		// Not matched on MangaBaka, so it has no format, year or known status.
		format: null,
		year: null,
		cover_url: `/api/covers?${new URLSearchParams({ module: 'mangadex', url: 'https://mangadex.test/sakamoto-days.jpg' })}`,
		in_library: true,
		count: 190,
		downloaded: 0
	},
	'/title/op/one-piece': {
		title: 'One Piece',
		alt_titles: 'ワンピース',
		authors: 'Eiichiro Oda',
		artists: 'Eiichiro Oda',
		genres: ['Action', 'Adventure', 'Comedy', 'Shounen'],
		status: 'ongoing',
		summary: 'Gol D. Roger was the King of the Pirates. His treasure is still out there.',
		summary_from_mangabaka: true,
		format: 'manga',
		year: 1997,
		cover_url: null,
		in_library: false,
		mangabaka: {
			id: 377,
			links: [
				{ label: 'MangaBaka', url: 'https://mangabaka.org/377' },
				{ label: 'AniList', url: 'https://anilist.co/manga/30013' },
				{ label: 'MangaUpdates', url: 'https://www.mangaupdates.com/series/pb8uwds' },
				{ label: 'MyAnimeList', url: 'https://myanimelist.net/manga/13' },
				{ label: 'viz.com', url: 'https://www.viz.com/one-piece' }
			]
		},
		count: 2000,
		downloaded: 0
	}
};

const json = (body: unknown, status = 200): Response =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export interface MockBackend {
	/** Answers `/api/*` requests from in-memory state. */
	fetch: (input: Request) => Promise<Response>;
	/** A fake `/api/events` stream that advances tasks and running jobs, logs, and posts one inbox item after 30 s. */
	eventSource: (url: string) => EventSourceLike;
	/** A small fake archive for a task's "Get files" link (there is no server to link to). */
	taskFilesUrl: (id: number) => string;
	logsDownloadUrl: () => string;
	/** A small fake archive for the "Download backup" link (there is no server to link to). */
	backupDownloadUrl: () => string;
}

export interface MockOptions {
	/**
	 * The password the mock requires, like `fmd2r serve --password`; `null` turns auth off.
	 * Defaults to `sessionStorage['fmd2r.mock.password']`, so a test can turn auth on.
	 */
	password?: string | null;
	/**
	 * How long, in ms, `GET /api/series` takes to answer, so a test can see the page while it loads.
	 * Defaults to `sessionStorage['fmd2r.mock.series-delay-ms']`, or no delay.
	 */
	seriesDelayMs?: number;
	/**
	 * How long, in ms, `GET /api/modules/{id}/settings` takes to answer, so a test can pick a module
	 * while the previous one shows. Defaults to `sessionStorage['fmd2r.mock.module-settings-delay-ms']`,
	 * or no delay.
	 */
	moduleSettingsDelayMs?: number;
	/**
	 * How long, in ms, each step of `POST /api/import` takes, so a test can see the page while
	 * it imports. Defaults to `sessionStorage['fmd2r.mock.import-step-delay-ms']`, or 150.
	 */
	importStepDelayMs?: number;
	/**
	 * Start with a MangaBaka database downloaded, so list titles carry formats and statuses.
	 * Defaults to whether `sessionStorage['fmd2r.mock.mangabaka']` is set.
	 */
	mangabaka?: boolean;
	/** Whether the server can use MangaBaka at all (`GET /api/metadata/mangabaka`'s `available`). */
	mangabakaAvailable?: boolean;
	/**
	 * Whether the install was set up; `false` is a fresh install, which shows the setup wizard.
	 * Defaults to true unless `sessionStorage['fmd2r.mock.fresh-install']` is set.
	 */
	setUp?: boolean;
	/**
	 * Whether the server listens on an address other machines can reach (`GET /api/health`'s
	 * `loopback` is false). Defaults to whether `sessionStorage['fmd2r.mock.open']` is set.
	 */
	open?: boolean;
	/**
	 * `fmd2r serve --external-auth`: authentication is handled in front of the server, overriding
	 * `server.external_auth`. Unset, the setting decides.
	 */
	externalAuth?: boolean;
	/**
	 * The settings overridden besides `server.auth_token` and `server.external_auth`, which
	 * `password` and `externalAuth` override.
	 */
	overridden?: string[];
	/** Whether the server says it runs in a container, like the Docker image. */
	inContainer?: boolean;
	/**
	 * When downloads resume (`HH:MM`) while the download schedule keeps them paused; `null` when
	 * they run. Defaults to `sessionStorage['fmd2r.mock.paused-until']`.
	 */
	pausedUntil?: string | null;
}

const PASSWORD_KEY = 'fmd2r.mock.password';
const SESSION_KEY = 'fmd2r.mock.session';
const SERIES_DELAY_KEY = 'fmd2r.mock.series-delay-ms';
const MODULE_SETTINGS_DELAY_KEY = 'fmd2r.mock.module-settings-delay-ms';
const IMPORT_STEP_KEY = 'fmd2r.mock.import-step-delay-ms';
const FRESH_INSTALL_KEY = 'fmd2r.mock.fresh-install';
const OPEN_KEY = 'fmd2r.mock.open';
const PAUSED_UNTIL_KEY = 'fmd2r.mock.paused-until';
const MANGABAKA_KEY = 'fmd2r.mock.mangabaka';
const SAVED_PASSWORD_KEY = 'fmd2r.mock.saved-password';
/** The library groups, which outlive a reload as fmd-server's do. */
const GROUPS_KEY = 'fmd2r.mock.library-groups';

/** A sessionStorage item, or `null` without storage (tests, private mode). */
const stored = (key: string): string | null => {
	try {
		return globalThis.sessionStorage?.getItem(key) ?? null;
	} catch {
		return null;
	}
};

/** Sets (or, with `null`, removes) a sessionStorage item; does nothing without storage. */
const store = (key: string, value: string | null) => {
	try {
		if (value === null) globalThis.sessionStorage?.removeItem(key);
		else globalThis.sessionStorage?.setItem(key, value);
	} catch {
		// Not persisted; the in-memory state still works.
	}
};

export function createMockBackend({
	password: fixedPassword = stored(PASSWORD_KEY),
	seriesDelayMs = Number(stored(SERIES_DELAY_KEY) ?? 0),
	moduleSettingsDelayMs = Number(stored(MODULE_SETTINGS_DELAY_KEY) ?? 0),
	importStepDelayMs = Number(stored(IMPORT_STEP_KEY) ?? 150),
	mangabaka = stored(MANGABAKA_KEY) !== null,
	mangabakaAvailable = true,
	setUp = stored(FRESH_INSTALL_KEY) === null,
	open = stored(OPEN_KEY) !== null,
	externalAuth,
	overridden = [],
	inContainer = false,
	pausedUntil = stored(PAUSED_UNTIL_KEY)
}: MockOptions = {}): MockBackend {
	/** Whether this tab holds a session; kept in sessionStorage so it survives a reload, like the cookie. */
	let loggedIn = stored(SESSION_KEY) !== null;
	const setLoggedIn = (value: boolean) => {
		loggedIn = value;
		store(SESSION_KEY, value ? '1' : null);
	};
	/** Fails each open fake event stream, as the server ends them all when the password changes. */
	const streamEnds = new Set<() => void>();

	/** The `server.auth_token` setting, kept in sessionStorage like the rest of the settings. */
	let savedPassword = stored(SAVED_PASSWORD_KEY);
	/** The password the server wants, if any: `fixedPassword` overrides the setting. */
	const requiredPassword = () => fixedPassword ?? savedPassword;
	/** A saved `server.auth_token` (from `PATCH /api/settings`) that changes it ends every session. */
	const savePassword = (patch: unknown) => {
		const server = isObject(patch) ? patch['server'] : undefined;
		if (!isObject(server) || !('auth_token' in server) || fixedPassword !== null) return;
		const next =
			typeof server['auth_token'] === 'string' && server['auth_token'] !== ''
				? server['auth_token']
				: null;
		if (next === savedPassword) return;
		savedPassword = next;
		store(SAVED_PASSWORD_KEY, next);
		setLoggedIn(false);
		// Like the server's `end_sessions`, which closes every event stream.
		for (const end of streamEnds) end();
	};
	const inbox = seedInbox();
	let tasks = seedTasks(Date.now());
	/** Every open fake event stream, so API calls can announce what they changed. */
	const streams = new Set<(type: string, payload: unknown) => void>();
	const broadcast = (type: string, payload: unknown) => {
		for (const emit of streams) emit(type, payload);
	};
	const jobs = seedJobs(Date.now());
	/**
	 * A folder change with `move_files`: fmd-server moves the files in the background and reports
	 * when done; the mock has no files, so it reports at once.
	 */
	const reportMove = (count: number) => {
		const item: InboxItem = {
			id: `downloads-moved-${Date.now()}`,
			kind: 'info',
			title: `Moved the downloads of ${count} series`,
			body: '',
			created_at: new Date().toISOString(),
			read: false
		};
		inbox.unshift(item);
		broadcast('inbox.new', item);
	};
	const about = seedAbout();
	const favoritesJob = jobs.find((j) => j.id === 'favorites');
	if (!favoritesJob) throw new Error('the mock jobs lack the favorites check');
	const favorites = createMockFavorites(
		favoritesJob,
		() => settings.getSettings().appearance.library_title,
		{ get: () => stored(GROUPS_KEY), set: (value) => store(GROUPS_KEY, value) }
	);
	const logs: LogLine[] = [];
	let logSeq = 0;
	const log = (level: LogLevel, target: string, module: string | null, message: string) => {
		const line: LogLine = {
			seq: ++logSeq,
			time: new Date().toISOString(),
			level,
			target,
			module,
			message
		};
		logs.push(line);
		if (logs.length > 2000) logs.shift();
		return line;
	};
	log('INFO', 'fmd_server', null, 'listening on 127.0.0.1:8080');
	for (let n = 1; n <= 40; n++) {
		log('DEBUG', 'fmd_lua', 'MangaDex', `GET https://api.mangadex.org/at-home/server/${n}`);
		if (n % 8 === 0) log('WARN', 'fmd.logger', 'MangaDex', 'rate limited, retrying in 2s');
	}
	log('ERROR', 'fmd.logger', 'Bato.to', "attempt to call a nil value (field 'ResolveRedirect')");
	log('INFO', 'fmd_core::jobs', null, 'favorites check started');

	const resolve = (raw: string): SeriesRef | null => {
		let url: URL;
		try {
			url = new URL(raw);
		} catch {
			return null;
		}
		const module_id = MODULES[url.hostname];
		// Like fmd-server: the path (and query) relative to the module's RootURL.
		const link = url.pathname + url.search;
		return module_id && link !== '/' ? { module_id, link } : null;
	};

	/** Chapters marked seen or unseen by hand (`POST /api/series/seen`), keyed like fmd-server's. */
	const marks = new Map<string, boolean>();
	const markKey = (module_id: string, link: string, chapter: string) =>
		[module_id, link, chapter].map((s) => s.toLowerCase()).join('\n');

	const series = (module_id: string, link: string): SeriesInfo | null => {
		const known = SERIES[link];
		if (!known || !Object.values(MODULES).includes(module_id)) return null;
		const { count, downloaded, ...info } = known;
		// Oldest first, as FMD2 modules list chapters.
		const chapters = Array.from({ length: count }, (_, i) => ({
			name: `Chapter ${i + 1}`,
			link: `${link}/chapter/${i + 1}`,
			downloaded: marks.get(markKey(module_id, link, `${link}/chapter/${i + 1}`)) ?? i < downloaded
		}));
		const host = Object.keys(MODULES).find((h) => MODULES[h] === module_id);
		const found: SeriesInfo = {
			...info,
			module_id,
			link,
			url: `https://${host}${link}`,
			chapters,
			in_library: favorites.has(module_id, link),
			mangabaka_match: 'unavailable'
		};
		if (!metadata.downloaded()) return found;
		// Like fmd-server: a match by hand wins over the automatic one.
		const picked = metadata.picked(module_id, link);
		const pick = picked === undefined ? undefined : metadata.series(picked);
		if (pick) {
			return {
				...found,
				format: pick.format,
				year: pick.year,
				mangabaka: { id: pick.id, links: metadata.links(pick.id) },
				mangabaka_match: 'manual'
			};
		}
		if (picked !== undefined) return { ...found, mangabaka: null, mangabaka_match: 'missing' };
		return { ...found, mangabaka_match: info.mangabaka ? 'automatic' : 'unmatched' };
	};

	let nextTaskId = 100;
	/** Queues `task` as fmd-server does: one waiting task holding the chosen chapters. */
	const createTask = (task: NewTask): TaskSummary => {
		const queued = mockTask(
			{
				id: nextTaskId++,
				title: task.title,
				module_id: task.module_id,
				link: task.link,
				save_to: settings.saveFolder(task.module_id, task.title, task.save_to ?? ''),
				status: 'waiting',
				chapter_count: task.chapters.length,
				total: 0,
				date_added: new Date().toISOString()
			},
			Date.now()
		);
		queued.chapters = chapterLabel(queued);
		tasks.push(queued);
		broadcast('task.status', { id: queued.id, status: queued.status, error: null });
		return queued;
	};

	const setStatus = (task: TaskSummary, status: TaskState, error: string | null = null) => {
		if (task.status === status) return;
		task.status = status;
		task.error = error;
		task.running = groupOf(status) === 'downloading';
		if (!task.running) task.bytes_per_sec = 0;
		broadcast('task.status', { id: task.id, status, error });
	};

	/** `POST /api/tasks/{id}/<action>`, following FMD2's `TDownloadManager` rules. */
	const act = (task: TaskSummary, action: TaskAction): void => {
		switch (action) {
			case 'start':
				if (task.enabled && ['stopped', 'failed'].includes(task.status)) setStatus(task, 'waiting');
				return;
			case 'stop':
				if (['waiting', 'downloading'].includes(groupOf(task.status))) {
					setStatus(task, 'stopped');
				}
				return;
			case 'redownload':
				if (task.enabled && task.status !== 'waiting' && !task.running) {
					Object.assign(task, { chapters_done: 0, current_chapter: 0, done: 0 });
					task.chapters = chapterLabel(task);
					setStatus(task, 'waiting');
				}
				return;
			case 'enable':
				if (!task.enabled) {
					task.enabled = true;
					setStatus(task, 'stopped');
				}
				return;
			case 'disable':
				if (task.enabled) {
					task.enabled = false;
					setStatus(task, 'disabled');
				}
				return;
		}
	};

	const detail = (task: TaskSummary): TaskDetail => ({
		task,
		chapters: Array.from({ length: task.chapter_count }, (_, i) => ({
			index: i,
			name: `Chapter ${i + 1}`,
			link: `${task.link}/chapter/${i + 1}`,
			status: i < task.chapters_done ? 'downloaded' : 'pending',
			done: i < task.chapters_done ? 20 : i === task.current_chapter ? task.done : 0,
			total: i <= task.current_chapter ? 20 : 0
		}))
	});

	const remove = (task: TaskSummary) => {
		tasks = tasks.filter((t) => t.id !== task.id);
		broadcast('task.removed', { id: task.id });
	};

	const taskFilesUrl = (id: number) => {
		const task = tasks.find((t) => t.id === id);
		const zip = (task?.chapter_count ?? 1) > 1;
		const blob = new Blob([`mock files of task ${id}`], {
			type: zip ? 'application/zip' : 'application/vnd.comicbook+zip'
		});
		return URL.createObjectURL(blob);
	};

	const settings = createMockSettings(setUp);
	const metadata = createMockMetadata(mangabaka, mangabakaAvailable);
	const lists = createMockLists(
		() => settings.getSettings().general.selected_websites,
		metadata.downloaded
	);
	const modules = (): ModuleSummary[] =>
		settings.listModules().map((m) => ({
			...m,
			capabilities: { update_list: true, info: true, download: true, account: false },
			...lists.summary(m.id)
		}));
	// Login succeeds for any non-empty username and password, like a module that accepts them.
	const accounts: Record<string, AccountInfo> = {
		ehentai: {
			module: 'ehentai',
			name: 'E-Hentai',
			enabled: true,
			username: 'reader',
			has_password: true,
			status: 'valid'
		},
		madokami: {
			module: 'madokami',
			name: 'Madokami',
			enabled: false,
			username: '',
			has_password: false,
			status: 'unknown'
		}
	};
	/** The write-only passwords, kept apart so no answer can carry one. */
	const passwords: Record<string, string> = { ehentai: 'secret', madokami: '' };
	/** Runs a settings update, answering a rejected one the way fmd-server does. */
	const update = async (
		req: Request,
		apply: (patch: Record<string, unknown>) => unknown,
		settingsOf: (patch: Record<string, unknown>) => unknown = (patch) => patch
	) => {
		const patch = (await req.json()) as unknown;
		if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
			return json({ status: 400, detail: 'expected a JSON object' }, 400);
		}
		try {
			const result = apply(patch as Record<string, unknown>);
			if (result !== null) savePassword(settingsOf(patch as Record<string, unknown>));
			return result === null ? new Response(null, { status: 404 }) : json(result);
		} catch (e) {
			if (!(e instanceof Invalid)) throw e;
			return json(
				{
					status: 422,
					title: 'Unprocessable Entity',
					detail: e.message,
					field: e.fields[0]?.field,
					fields: e.fields
				},
				422
			);
		}
	};

	/** The `import` job, listed once an import ran, as fmd-server registers it. */
	const importJob: JobState = {
		id: 'import',
		title: 'Import from FMD2',
		state: 'idle',
		done: 0,
		total: 5,
		last_run: null,
		next_run: null,
		last_error: null
	};
	/**
	 * `POST /api/import`: anything starting like a zip is the mock's FMD2 userdata; an import adds
	 * its favorite, One Piece, to the library, and its settings.
	 */
	const importUserdata = async (req: Request, query: URLSearchParams): Promise<Response> => {
		if (importJob.state === 'running') {
			return json({ status: 409, detail: 'job is already running' }, 409);
		}
		const zip = new Uint8Array(await req.arrayBuffer());
		if (zip[0] !== 0x50 || zip[1] !== 0x4b) {
			return json({ status: 400, detail: 'not a zip file: invalid Zip archive' }, 400);
		}
		const zone = query.get('timezone');
		if (zone && !Intl.supportedValuesOf('timeZone').includes(zone)) {
			return json({ status: 422, detail: `unknown time zone "${zone}"`, field: 'timezone' }, 422);
		}
		if (!jobs.includes(importJob)) jobs.push(importJob);
		Object.assign(importJob, { state: 'running', done: 0, last_run: new Date().toISOString() });
		broadcast('job.state', importJob);
		for (let step = 1; step <= importJob.total; step++) {
			await new Promise((resolve) => setTimeout(resolve, importStepDelayMs));
			importJob.done = step;
			broadcast('job.state', importJob);
		}
		const dryRun = query.get('dry_run') === 'true';
		const onePiece = series('mangadex', '/title/op/one-piece');
		const exists = favorites.has('mangadex', '/title/op/one-piece');
		if (!dryRun && onePiece && !exists)
			favorites.add(onePiece, 'MangaDex', '/data/downloads/One Piece');
		if (!dryRun) settings.patchSettings(mockImportedSettings(query.getAll('map_path')));
		importJob.state = 'done';
		broadcast('job.state', importJob);
		return json(mockImportReport(dryRun, query.getAll('map_path'), exists));
	};

	/**
	 * `POST /api/setup/restore`: anything starting like a zip is a valid backup, staged for a
	 * restart the mock never has; refused once set up, as the server does.
	 */
	const restoreBackup = async (req: Request): Promise<Response> => {
		if (settings.getSettings().general.setup_completed) {
			const detail = 'FMD2r is set up already: stop it and restore with `fmd2r restore`';
			return json({ status: 409, detail }, 409);
		}
		const zip = new Uint8Array(await req.arrayBuffer());
		if (zip[0] !== 0x50 || zip[1] !== 0x4b) {
			return json({ status: 400, detail: 'not a zip file: invalid Zip archive' }, 400);
		}
		return new Response(null, { status: 204 });
	};

	const fetch = async (req: Request): Promise<Response> => {
		const { pathname, searchParams } = new URL(req.url);
		const route = `${req.method} ${pathname}`;

		if (route === 'GET /api/health')
			return json({
				status: 'ok',
				auth: requiredPassword() !== null,
				external_auth: externalAuth ?? settings.getSettings().server.external_auth,
				loopback: !open,
				in_container: inContainer,
				overridden: [
					...overridden,
					...(fixedPassword === null ? [] : ['server.auth_token']),
					...(externalAuth === undefined ? [] : ['server.external_auth'])
				]
			});
		if (route === 'POST /api/login') {
			const body = (await req.json()) as { password?: unknown } | null;
			if (requiredPassword() !== null && body?.password !== requiredPassword()) {
				return json({ status: 401, title: 'Unauthorized' }, 401);
			}
			if (requiredPassword() !== null) setLoggedIn(true);
			return new Response(null, { status: 204 });
		}
		if (route === 'POST /api/logout') {
			setLoggedIn(false);
			return new Response(null, { status: 204 });
		}
		if (requiredPassword() !== null && !loggedIn) {
			return json({ status: 401, title: 'Unauthorized' }, 401);
		}
		if (route === 'GET /api/inbox') return json(inbox);
		if (route === 'GET /api/tasks') {
			const counts = { downloading: 0, waiting: 0, stopped: 0, finished: 0 };
			for (const task of tasks) counts[groupOf(task.status)]++;
			const page = Number(searchParams.get('page') ?? 1);
			const perPage = Number(searchParams.get('per_page') ?? 100);
			const items = tasks.slice((page - 1) * perPage, page * perPage);
			return json({
				items,
				total: tasks.length,
				page,
				per_page: perPage,
				counts,
				paused_until: pausedUntil
			});
		}
		if (route === 'POST /api/tasks/start-all' || route === 'POST /api/tasks/stop-all') {
			for (const task of tasks) {
				if (route.endsWith('start-all')) {
					if (task.status !== 'finished' && task.enabled && !task.running) {
						setStatus(task, 'waiting');
					}
				} else act(task, 'stop');
			}
			return new Response(null, { status: 204 });
		}
		if (route === 'POST /api/tasks/reorder') {
			const { ids } = (await req.json()) as TaskOrder;
			const first = ids.flatMap((id) => tasks.filter((t) => t.id === id));
			tasks = [...first, ...tasks.filter((t) => !ids.includes(t.id))];
			broadcast('task.reordered', {});
			return new Response(null, { status: 204 });
		}
		if (route === 'DELETE /api/tasks') {
			if (searchParams.get('status') !== 'finished') {
				return json({ status: 400, detail: 'pass status=finished' }, 400);
			}
			for (const task of tasks.filter((t) => t.status === 'finished')) remove(task);
			return new Response(null, { status: 204 });
		}
		const taskRoute = /^(GET|POST|DELETE) \/api\/tasks\/(\d+)(?:\/([a-z]+))?$/.exec(route);
		if (taskRoute) {
			const [, method, id, action] = taskRoute;
			const task = tasks.find((t) => t.id === Number(id));
			if (!task) return json({ status: 404, title: 'Not Found', detail: 'no such task' }, 404);
			if (method === 'GET' && !action) return json(detail(task));
			if (method === 'DELETE' && !action) {
				remove(task);
				return new Response(null, { status: 204 });
			}
			if (method === 'POST' && action && isTaskAction(action)) {
				act(task, action);
				return json(task);
			}
		}
		if (route === 'POST /api/tasks') {
			// Untrusted input: check the shape instead of trusting the generated type.
			const body = (await req.json()) as Partial<NewTask> | null;
			if (!body || typeof body.title !== 'string' || !Array.isArray(body.chapters)) {
				return json({ status: 400, detail: 'expected a task' }, 400);
			}
			if (body.chapters.length === 0) {
				return json({ status: 422, detail: 'no chapters to download', field: 'chapters' }, 422);
			}
			return json(createTask(body as NewTask), 201);
		}
		if (route === 'GET /api/series') {
			if (seriesDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, seriesDelayMs));
			const info = series(searchParams.get('module') ?? '', searchParams.get('link') ?? '');
			// Like fmd-server: a favorite keeps the cover its series page found.
			if (info?.cover_url) favorites.storeCover(info.module_id, info.link, info.cover_url);
			return info
				? json(info)
				: json({ status: 404, title: 'Not Found', detail: 'series not found' }, 404);
		}
		if (route === 'GET /api/favorites') return json(favorites.list());
		if (route === 'POST /api/favorites') {
			// Untrusted input: check the shape instead of trusting the generated type.
			const body = (await req.json()) as {
				module_id?: unknown;
				link?: unknown;
				save_to?: unknown;
			} | null;
			const info =
				typeof body?.module_id === 'string' && typeof body.link === 'string'
					? series(body.module_id, body.link)
					: null;
			if (!info) return json({ status: 404, detail: 'series not found' }, 404);
			const website = modules().find((m) => m.id === info.module_id)?.name ?? info.module_id;
			const dir = typeof body?.save_to === 'string' ? body.save_to : '';
			const saveTo = settings.saveFolder(info.module_id, info.title, dir);
			const { status, body: added } = favorites.add(info, website, saveTo);
			return json(added, status);
		}
		if (route === 'POST /api/favorites/bulk') {
			const change = (await req.json()) as BulkChange;
			const { status, body } = favorites.bulk(change, (f, dir) =>
				settings.saveFolder(f.module_id, f.title, dir)
			);
			if (status === 200 && change.move_files && change.destination != null) {
				reportMove(change.ids.length);
			}
			return json(body, status);
		}
		if (route === 'POST /api/favorites/check' || route === 'POST /api/favorites/check-missing') {
			const body = (await req.json().catch(() => ({}))) as { ids?: number[] } | null;
			const mode = route.endsWith('missing') ? 'missing' : 'new';
			return favorites.start(body?.ids ?? null, mode)
				? new Response(null, { status: 202 })
				: json({ status: 409, detail: 'a favorites check is already running' }, 409);
		}
		const favorite =
			/^(PATCH|DELETE) \/api\/favorites\/(\d+)$|^POST \/api\/favorites\/(\d+)\/check-missing$/.exec(
				route
			);
		if (favorite) {
			const id = Number(favorite[2] ?? favorite[3]);
			if (favorite[1] === 'PATCH') {
				const patch = (await req.json()) as FavoritePatch;
				const { status, body } = favorites.patch(id, patch);
				if (status === 200 && patch.move_files && patch.save_to != null) reportMove(1);
				return body ? json(body, status) : new Response(null, { status });
			}
			if (favorite[1] === 'DELETE')
				return new Response(null, { status: favorites.remove(id).status });
			return favorites.start([id], 'missing')
				? new Response(null, { status: 202 })
				: json({ status: 409, detail: 'a favorites check is already running' }, 409);
		}
		if (route === 'GET /api/library/groups') return json(favorites.listGroups());
		if (route === 'POST /api/library/groups') {
			const body = (await req.json()) as { name?: unknown; rule?: RuleView | null } | null;
			const { status, body: created } = favorites.createGroup(body?.name, body?.rule);
			return json(created, status);
		}
		if (route === 'POST /api/library/groups/reorder') {
			const body = (await req.json()) as { ids?: number[] } | null;
			return new Response(null, { status: favorites.reorderGroups(body?.ids ?? []).status });
		}
		const group = /^(PATCH|DELETE) \/api\/library\/groups\/(\d+)$/.exec(route);
		if (group) {
			const id = Number(group[2]);
			if (group[1] === 'DELETE')
				return new Response(null, { status: favorites.deleteGroup(id).status });
			const { status, body } = favorites.patchGroup(id, (await req.json()) as GroupPatch);
			return body ? json(body, status) : new Response(null, { status });
		}
		if (route === 'POST /api/import') return importUserdata(req, searchParams);
		if (route === 'POST /api/setup/restore') return restoreBackup(req);
		if (route === 'GET /api/logs') return json(logs);
		if (route === 'GET /api/jobs') return json(jobs);
		if (route === 'GET /api/settings') return json(settings.getSettings());
		if (route === 'PATCH /api/settings') return update(req, settings.patchSettings);
		if (route === 'PATCH /api/settings/all')
			return update(req, settings.patchAll, (save) => save['settings']);
		if (route === 'POST /api/settings/comic-server/test') {
			return json(settings.testComicServer((await req.json()) as ComicServerTestRequest));
		}
		if (route === 'POST /api/destinations/relocate') {
			const { relocations, move_files, dry_run } = (await req.json()) as RelocateRequest;
			const dryRun = dry_run ?? false;
			const series = favorites.relocate(relocations, dryRun);
			const counts = relocations.map(({ from, to }, i) => ({
				from,
				to,
				series: series[i] ?? 0,
				websites: settings.relocateWebsites(from, to, dryRun)
			}));
			const moved = series.reduce((n, c) => n + c, 0);
			if (move_files && !dryRun && moved > 0) reportMove(moved);
			return json(counts);
		}
		if (route === 'POST /api/check-folders') {
			const body = (await req.json()) as { paths?: unknown } | null;
			const paths = Array.isArray(body?.paths) ? body.paths.map(String) : [];
			return json(settings.checkFolders(paths));
		}
		const notificationTest = route.match(/^POST \/api\/notifications\/([^/]+)\/test$/);
		if (notificationTest) {
			const channel = notificationTest[1];
			const { ntfy, discord, webhook } = settings.getSettings().notifications;
			const urls: Record<string, boolean> = {
				ntfy: ntfy.topic_url !== '',
				discord: discord.has_webhook_url,
				webhook: webhook.url !== ''
			};
			if (channel === undefined || !(channel in urls)) {
				return json({ status: 400, detail: `unknown channel ${channel}` }, 400);
			}
			return json(
				urls[channel]
					? { delivered: true, error: null }
					: { delivered: false, error: 'No URL is set.' }
			);
		}
		if (route === 'POST /api/save-folder') {
			const body = (await req.json()) as Partial<SaveFolderRequest> | null;
			if (typeof body?.module_id !== 'string' || typeof body.title !== 'string') {
				return json({ status: 400, detail: 'expected a series' }, 400);
			}
			return json({ folder: settings.saveFolder(body.module_id, body.title, body.save_to ?? '') });
		}
		if (route === 'POST /api/series/seen') {
			// Untrusted input: check the shape instead of trusting the generated type.
			const body = (await req.json()) as Partial<SeenChange> | null;
			if (
				typeof body?.module_id !== 'string' ||
				typeof body.link !== 'string' ||
				!Array.isArray(body.chapters) ||
				typeof body.seen !== 'boolean'
			) {
				return json({ status: 400, detail: 'expected chapters to mark' }, 400);
			}
			for (const chapter of body.chapters) {
				marks.set(markKey(body.module_id, body.link, chapter), body.seen);
			}
			return new Response(null, { status: 204 });
		}
		if (route === 'POST /api/preview-rename') {
			return json(settings.previewRename((await req.json()) as RenamePreviewRequest));
		}
		if (route === 'GET /api/modules') return json(modules());
		if (route === 'GET /api/lists/search') return json(lists.search(searchParams));
		if (route === 'GET /api/lists/facets') return json(lists.facets(searchParams));
		if (route === 'GET /api/metadata/mangabaka') return json(metadata.status());
		if (route === 'POST /api/metadata/mangabaka/download') {
			return metadata.start()
				? new Response(null, { status: 202 })
				: json({ status: 409, detail: 'already downloading' }, 409);
		}
		if (route === 'POST /api/metadata/mangabaka/cancel') {
			return metadata.cancel()
				? new Response(null, { status: 202 })
				: json({ status: 409, detail: 'not downloading' }, 409);
		}
		if (route === 'GET /api/metadata/search') {
			if (!metadata.downloaded()) {
				return json({ status: 503, detail: 'the MangaBaka database is not downloaded' }, 503);
			}
			return json(metadata.search(searchParams.get('q') ?? ''));
		}
		if (route === 'PUT /api/series/match') {
			if (!metadata.downloaded()) {
				return json({ status: 503, detail: 'the MangaBaka database is not downloaded' }, 503);
			}
			// Untrusted input: check the shape instead of trusting the generated type.
			const body = (await req.json()) as {
				module?: unknown;
				link?: unknown;
				series_id?: unknown;
			} | null;
			if (
				typeof body?.module !== 'string' ||
				typeof body.link !== 'string' ||
				typeof body.series_id !== 'number'
			) {
				return json({ status: 400, detail: 'expected a match' }, 400);
			}
			return metadata.pick(body.module, body.link, body.series_id)
				? new Response(null, { status: 204 })
				: json(
						{ status: 404, detail: `MangaBaka series ${body.series_id} is not in the database` },
						404
					);
		}
		if (route === 'DELETE /api/series/match') {
			metadata.unpick(searchParams.get('module') ?? '', searchParams.get('link') ?? '');
			return new Response(null, { status: 204 });
		}
		if (route === 'DELETE /api/metadata/mangabaka') {
			return metadata.remove()
				? new Response(null, { status: 204 })
				: json({ status: 409, detail: 'a download is running' }, 409);
		}
		const listJob = /^POST \/api\/lists\/([^/]+)\/(update|import-db|cancel)$/.exec(route);
		if (listJob?.[1]) {
			const module = decodeURIComponent(listJob[1]);
			if (!modules().some((m) => m.id === module)) return json({ status: 404 }, 404);
			if (listJob[2] === 'cancel') {
				return lists.cancel(module)
					? new Response(null, { status: 202 })
					: json({ status: 409, detail: 'no list job is running' }, 409);
			}
			const job = listJob[2] === 'update' ? 'update' : 'import_db';
			if (!lists.start(module, job)) {
				return json({ status: 409, detail: 'a list job is already running' }, 409);
			}
			return json({ module_id: module, job }, 202);
		}
		if (route === 'GET /api/accounts') return json(Object.values(accounts));
		const account =
			/^(PUT|DELETE) \/api\/accounts\/([^/]+)$|^POST \/api\/accounts\/([^/]+)\/login$/.exec(route);
		if (account) {
			const entry = accounts[decodeURIComponent(account[2] ?? account[3] ?? '')];
			if (!entry) return new Response(null, { status: 404 });
			if (account[1] === 'PUT') {
				const body = (await req.json()) as AccountRequest;
				const password = passwords[entry.module] ?? '';
				const changed =
					(body.username != null && body.username !== entry.username) ||
					(body.password != null && body.password !== password);
				entry.username = body.username ?? entry.username;
				passwords[entry.module] = body.password ?? password;
				entry.has_password = passwords[entry.module] !== '';
				entry.enabled = body.enabled ?? entry.enabled;
				if (changed) entry.status = 'unknown';
				return json(entry);
			}
			if (account[1] === 'DELETE') {
				Object.assign(entry, {
					enabled: false,
					username: '',
					has_password: false,
					status: 'unknown'
				});
				passwords[entry.module] = '';
				return new Response(null, { status: 204 });
			}
			await new Promise((resolve) => setTimeout(resolve, 600));
			entry.status = entry.username && passwords[entry.module] ? 'valid' : 'invalid';
			return json(entry);
		}
		const moduleSettings = /^(GET|PATCH) \/api\/modules\/([^/]+)\/settings$/.exec(route);
		if (moduleSettings?.[2]) {
			const id = decodeURIComponent(moduleSettings[2]);
			if (moduleSettings[1] === 'PATCH') {
				return update(req, (patch) => settings.patchModule(id, patch));
			}
			if (moduleSettingsDelayMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, moduleSettingsDelayMs));
			}
			const view = settings.getModule(id);
			return view ? json(view) : new Response(null, { status: 404 });
		}
		if (route === 'GET /api/about') {
			return json({
				...about,
				uptime_secs: about.uptime_secs + Math.round(performance.now() / 1000)
			});
		}

		const control = /^POST \/api\/jobs\/([^/]+)\/(run|cancel)$/.exec(route);
		if (control?.[1]) {
			const job = jobs.find((j) => j.id === decodeURIComponent(control[1] ?? ''));
			if (!job) return json({ status: 404, title: 'Not Found' }, 404);
			const running = job.state === 'running';
			if (job === favoritesJob) {
				const ok = control[2] === 'run' ? favorites.start(null, 'new') : favorites.cancel();
				return ok
					? json(job, 202)
					: json({ status: 409, detail: `job is ${running ? 'already' : 'not'} running` }, 409);
			}
			if (control[2] === 'run') {
				if (running) return json({ status: 409, detail: 'job is already running' }, 409);
				Object.assign(job, {
					state: 'running',
					done: 0,
					total: JOB_RUN_SIZE[job.id] ?? 10,
					last_run: new Date().toISOString(),
					last_error: null
				});
				log('INFO', 'fmd_core::jobs', null, `${job.title} started`);
			} else {
				if (!running) return json({ status: 409, detail: 'job is not running' }, 409);
				job.state = 'idle';
				log('INFO', 'fmd_core::jobs', null, `${job.title} cancelled`);
			}
			return json(job, 202);
		}

		if (route === 'POST /api/inbox/read') {
			for (const item of inbox) item.read = true;
			return new Response(null, { status: 204 });
		}
		if (route === 'DELETE /api/inbox') {
			if (searchParams.get('read') !== 'true') {
				return json({ status: 400, title: 'Bad Request', detail: 'pass read=true' }, 400);
			}
			const unread = inbox.filter((i) => !i.read);
			inbox.splice(0, inbox.length, ...unread);
			return new Response(null, { status: 204 });
		}
		const one = /^DELETE \/api\/inbox\/([^/]+)$/.exec(route);
		if (one?.[1]) {
			const at = inbox.findIndex((i) => i.id === decodeURIComponent(one[1] ?? ''));
			if (at < 0) return new Response(null, { status: 404 });
			inbox.splice(at, 1);
			return new Response(null, { status: 204 });
		}
		const read = /^POST \/api\/inbox\/([^/]+)\/read$/.exec(route);
		if (read?.[1]) {
			const item = inbox.find((i) => i.id === decodeURIComponent(read[1] ?? ''));
			if (!item) return new Response(null, { status: 404 });
			item.read = true;
			return new Response(null, { status: 204 });
		}

		if (route === 'POST /api/resolve') {
			// Untrusted input: check the shape instead of trusting the generated type.
			const body = (await req.json()) as Partial<ResolveBody> | null;
			const ref = typeof body?.url === 'string' ? resolve(body.url) : null;
			return ref ? json(ref) : new Response(null, { status: 404 });
		}

		return new Response(null, { status: 404 });
	};

	const eventSource = (): EventSourceLike => {
		const listeners = new Map<string, ((ev: MessageEvent<string>) => void)[]>();
		const emit = (type: string, payload: unknown) => {
			const ev = new MessageEvent<string>(type, { data: JSON.stringify(payload) });
			for (const listener of listeners.get(type) ?? []) listener(ev);
		};

		streams.add(emit);

		let ticks = 0;
		const tick = () => {
			ticks++;
			// Waiting tasks start while fewer than two download, unless the schedule pauses them.
			for (const task of pausedUntil === null ? tasks : []) {
				const running = tasks.filter((t) => t.status === 'downloading').length;
				if (task.status === 'waiting' && running < 2) setStatus(task, 'downloading');
			}
			for (const task of tasks) {
				if (task.status !== 'downloading') continue;
				task.total ||= 20;
				task.done = Math.min(task.done + 1, task.total);
				task.bytes_per_sec = Math.round(1_500_000 + Math.random() * 1_500_000);
				if (task.done === task.total) {
					task.chapters_done++;
					if (task.chapters_done >= task.chapter_count) {
						task.date_last_downloaded = new Date().toISOString();
						setStatus(task, 'finished');
						continue;
					}
					Object.assign(task, { current_chapter: task.chapters_done, done: 0 });
					task.chapters = chapterLabel(task);
				}
				emit('task.progress', task);
				emit(
					'log',
					log(
						'INFO',
						'fmd.logger',
						'MangaDex',
						`${task.title}: page ${task.done}/${task.total} saved`
					)
				);
			}
			const found = favorites.tick(emit);
			if (found) {
				inbox.unshift(found);
				emit('inbox.new', found);
			}
			for (const job of jobs) {
				if (job.state !== 'running' || job === favoritesJob) continue;
				job.done = Math.min(job.done + Math.ceil(job.total / 20), job.total);
				if (job.done === job.total) {
					job.state = 'done';
					emit('log', log('INFO', 'fmd_core::jobs', null, `${job.title} finished`));
				}
				emit('job.state', job);
			}
			lists.tick((event) => emit(`job.lists.${event.kind}`, event));
			metadata.tick((event) => emit(`job.metadata.${event.kind}`, event));
			// Late enough not to disturb the smoke tests, early enough to see in `npm run dev:mock`.
			if (ticks === 30) {
				const item: InboxItem = {
					id: 'download-failed',
					kind: 'error',
					title: 'Blue Lock Ch. 3 failed',
					body: 'HTTP 403 from the image host after 3 retries.',
					created_at: new Date().toISOString(),
					read: false
				};
				inbox.unshift(item);
				emit('inbox.new', item);
			}
		};

		const es: EventSourceLike = {
			onopen: null,
			onerror: null,
			addEventListener(type, listener) {
				listeners.set(type, [...(listeners.get(type) ?? []), listener]);
			},
			close() {
				streams.delete(emit);
				streamEnds.delete(end);
				clearTimeout(opening);
				clearInterval(timer);
			}
		};
		const end = () => es.onerror?.(new Event('error'));
		streamEnds.add(end);
		const opening = setTimeout(() => es.onopen?.(new Event('open')), 0);
		const timer = setInterval(tick, 1000);
		return es;
	};

	let logsUrl: string | null = null;
	const logsDownloadUrl = () => {
		if (logsUrl) URL.revokeObjectURL(logsUrl);
		const body = logs.map((line) => JSON.stringify(line)).join('\n') + '\n';
		logsUrl = URL.createObjectURL(new Blob([body], { type: 'application/x-ndjson' }));
		return logsUrl;
	};

	const backupDownloadUrl = () =>
		URL.createObjectURL(new Blob(['mock backup'], { type: 'application/zip' }));

	return { fetch, eventSource, taskFilesUrl, logsDownloadUrl, backupDownloadUrl };
}
