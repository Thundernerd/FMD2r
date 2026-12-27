import { expect, test, type Page } from '@playwright/test';

/** Overrides tokens the way a `custom.css` does: a plain `:root` rule after the app's styles. */
const override = (page: Page, tokens: string) =>
	page.addStyleTag({ content: `:root { ${tokens} }` });

const FRIEREN = '/series?module=mangadex&link=%2Ftitle%2Fabc123%2Ffrieren';

/** The blank cover of a Library card; the mock has no cover images. */
const tile = (page: Page) =>
	page.getByRole('list', { name: 'Series' }).getByRole('link').first().locator('.cover.blank');

/** The computed gradient of the tile's hue at `top` to its hue + 40 at `bottom`. */
const gradient = (page: Page, top: string, bottom: string) =>
	tile(page).evaluate(
		(node, [top, bottom]) => {
			const hue = getComputedStyle(node).getPropertyValue('--h');
			const probe = document.body.appendChild(document.createElement('div'));
			probe.style.background = `linear-gradient(160deg, hsl(${hue} ${top}), hsl(calc(${hue} + 40) ${bottom}))`;
			const image = getComputedStyle(probe).backgroundImage;
			probe.remove();
			return image;
		},
		[top, bottom] as const
	);

/** The ways a page gets its mode: the OS, or `data-theme` against the OS. */
const MODES = [
	{ name: 'light', os: 'light', theme: null, plain: '18% 74%' },
	{ name: 'dark', os: 'dark', theme: null, plain: '14% 30%' },
	{ name: 'light on a dark OS', os: 'dark', theme: 'light', plain: '18% 74%' },
	{ name: 'dark on a light OS', os: 'light', theme: 'dark', plain: '14% 30%' }
] as const;

for (const { name, os, theme, plain } of MODES) {
	test(`the cover tones are the ends of the blank covers' gradient, in ${name}`, async ({
		page
	}) => {
		await page.emulateMedia({ colorScheme: os });
		for (const [tokens, top, bottom] of [
			['--cover-tone-top: 80% 60%; --cover-tone-bottom: 70% 20%;', '80% 60%', '70% 20%'],
			// The other end keeps the tone it always had.
			['--cover-tone-top: 80% 60%;', '80% 60%', '50% 28%'],
			['--cover-tone-bottom: 70% 20%;', '45% 52%', '70% 20%']
		] as const) {
			await page.goto('/');
			await expect(tile(page)).toBeVisible();
			await page.evaluate((theme) => {
				if (theme) document.documentElement.dataset.theme = theme;
			}, theme);

			// Without an override it is flat, in every theme.
			for (const style of ['default', 'high-contrast', 'warm', 'compact']) {
				await page.evaluate((style) => (document.documentElement.dataset.style = style), style);
				await expect(tile(page)).toHaveCSS('background-image', 'none');
				await expect(tile(page)).toHaveCSS('background-color', await flat(page, plain));
			}

			await override(page, tokens);
			const expected = await gradient(page, top, bottom);
			expect(expected).toContain('linear-gradient(160deg, rgb');
			await expect(tile(page)).toHaveCSS('background-image', expected);
		}
	});
}

test('--cover-placeholder is the whole background of a series without a cover', async ({
	page
}) => {
	await page.goto(FRIEREN);
	const cover = page.locator('.hero .cover.blank');
	await expect(cover).toBeVisible();
	await override(page, '--cover-placeholder: rgb(1, 2, 3);');
	await expect(cover).toHaveCSS('background-color', 'rgb(1, 2, 3)');
	await override(page, '--cover-placeholder: linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6));');
	await expect(cover).toHaveCSS('background-image', 'linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6))');
});

for (const mode of ['light', 'dark'] as const) {
	test(`--idle and --idle-soft colour the neutral statuses in ${mode} mode`, async ({ page }) => {
		const idle = '--idle: rgb(1, 2, 3); --idle-soft: rgb(4, 5, 6);';
		await page.emulateMedia({ colorScheme: mode });

		await page.goto('/');
		const paused = page.getByText('Paused', { exact: true });
		await expect(paused).toBeVisible();
		await override(page, idle);
		await expect(paused).toHaveCSS('color', 'rgb(1, 2, 3)');
		await expect(paused).toHaveCSS('background-color', 'rgb(4, 5, 6)');
		// A failure keeps its own colours.
		await expect(page.getByText('Not found', { exact: true })).not.toHaveCSS(
			'background-color',
			'rgb(4, 5, 6)'
		);

		await page.goto('/queue');
		const task = page.getByRole('listitem', { name: 'Sakamoto Days' });
		await expect(task).toBeVisible();
		await override(page, idle);
		await expect(task.getByText('Stopped', { exact: true })).toHaveCSS('color', 'rgb(1, 2, 3)');
		await task.getByRole('button', { name: 'More' }).click();
		await page.getByRole('button', { name: 'Disable' }).click();
		await expect(task.getByText('Disabled', { exact: true })).toHaveCSS('color', 'rgb(1, 2, 3)');

		await page.goto(FRIEREN);
		await page.getByRole('button', { name: 'Pause checking' }).click();
		await override(page, idle);
		await expect(page.getByText('In library, checking paused')).toHaveCSS('color', 'rgb(1, 2, 3)');

		await page.goto('/series?module=mangadex&link=%2Ftitle%2Fsd%2Fsakamoto-days');
		const status = page.getByText('Unknown', { exact: true });
		await expect(status).toBeVisible();
		await override(page, idle);
		await expect(status).toHaveCSS('color', 'rgb(1, 2, 3)');
	});
}

/** The colour of the tile's own hue at `tone`. */
function flat(page: Page, tone: string): Promise<string> {
	return tile(page).evaluate((node, tone) => {
		const probe = document.body.appendChild(document.createElement('div'));
		probe.style.background = `hsl(${getComputedStyle(node).getPropertyValue('--h')} ${tone})`;
		const colour = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return colour;
	}, tone);
}
