import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../..');

/** The only file that may spell out a font size or a colour; everything else uses its tokens, so
 * overriding them restyles the whole app (T88, issue #219). */
const TOKENS = 'lib/styles/tokens.css';

const HARD_CODED: [string, RegExp][] = [
	['a font size in px', /font-size\s*:\s*[\d.]+px/gi],
	['a font shorthand with a size in px', /\bfont\s*:[^;]*?[\d.]+px/gi],
	['a hex colour', /#[0-9a-f]{3,8}\b/gi],
	['an rgb() colour', /\brgba?\s*\(/gi],
	// `hsl(var(--h) var(--tone))` is fine: the hue is per series, the tone a token.
	['an hsl() colour with a literal tone', /\bhsla?\s*\((?:[^()]|\([^()]*\))*?\d%/gi]
];

/** The token names, which `custom.css` files rely on (the root README calls them the stable API):
 * add to this list, but don't rename or remove any. */
const NAMES = `
	--text-scale --bg --surface --surface-2 --line --fg
	--muted --ok --warn --bad --idle --ok-soft
	--warn-soft --bad-soft --idle-soft --edge --shadow --scrim
	--on-cover --on-cover-shadow --cover-tone-top --cover-tone-bottom --cover-placeholder --f-display
	--f-body --f-mono --fs-xs --fs-sm --fs-ui --fs-card
	--fs-md --fs-search --fs-lg --fs-xl --fs-title --fs-h2
	--fs-h1 --fs-hero --lh --sp-1 --sp-2 --sp-3
	--sp-4 --sp-5 --sp-6 --r --r-lg --r-xl
	--r-pill --focus-w --page-max --bottom-nav-h --safe-bottom --safe-top
	--accent --accent-fg --accent-soft
`
	.trim()
	.split(/\s+/);

/** Tokens for the app's own use, which may change. */
const INTERNAL = [
	'--cover-plain-light',
	'--cover-plain-dark',
	'--cover-other-top',
	'--cover-other-bottom'
];

/** Tokens kept for the files that set them, though nothing in the app uses them now. */
const UNUSED = ['--on-cover', '--on-cover-shadow'];

function styled(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return styled(path);
		return /\.(svelte|css)$/.test(entry.name) ? [relative(SRC, path)] : [];
	});
}

/** The CSS in a file: all of a stylesheet, or a component's `<style>` blocks and `style` attributes. */
function css(file: string): string {
	const text = readFileSync(join(SRC, file), 'utf8');
	if (file.endsWith('.css')) return text;
	const blocks = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
	const attrs = [...text.matchAll(/\sstyle(?::[\w-]+)?=(["'])([\s\S]*?)\1/g)].map((m) => m[2]);
	return [...blocks, ...attrs].join('\n');
}

describe('style tokens', () => {
	const files = styled(SRC).filter((file) => file !== TOKENS);

	it('finds the stylesheets and components to check', () => {
		expect(files).toContain('lib/styles/app.css');
		expect(files).toContain('routes/+page.svelte');
	});

	it.each(files)('%s takes its font sizes and colours from tokens', (file) => {
		const text = css(file);
		const found = HARD_CODED.flatMap(([what, re]) =>
			[...text.matchAll(re)].map((m) => `${what}: ${m[0]}`)
		);
		expect(found).toEqual([]);
	});

	it('keep their names', () => {
		const root = css(TOKENS).replace(/\/\*[\s\S]*?\*\//g, '');
		const defined = new Set([...root.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
		expect([...defined].sort()).toEqual([...NAMES, ...INTERNAL].sort());
	});

	it('all have an effect', () => {
		const text = [TOKENS, ...files].map((file) => readFileSync(join(SRC, file), 'utf8')).join('\n');
		const used = new Set([...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]));
		expect([...NAMES, ...INTERNAL].filter((name) => !used.has(name))).toEqual(UNUSED);
	});
});
