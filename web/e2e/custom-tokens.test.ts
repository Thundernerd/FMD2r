import { expect, test, type Locator, type Page } from '@playwright/test';

/** Overrides tokens the way a `custom.css` does: a plain `:root` rule after the app's styles. */
const override = (page: Page, tokens: string) =>
	page.addStyleTag({ content: `:root { ${tokens} }` });

const FRIEREN = '/series?module=mangadex&link=%2Ftitle%2Fabc123%2Ffrieren';

/** The blank cover of a Library card; the mock has no cover images. */
const tile = (page: Page) =>
	page.getByRole('list', { name: 'Series' }).getByRole('link').first().locator('.cover.blank');

const WHITE = 'rgb(255, 255, 255)';

for (const [mode, token, other] of [
	['light', '--cover-tone-top', '--cover-tone-bottom'],
	['dark', '--cover-tone-bottom', '--cover-tone-top']
] as const) {
	test(`${token} sets the blank covers' tone in ${mode} mode`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: mode });
		await page.goto('/');
		await expect(tile(page)).toBeVisible();
		const original = await background(tile(page));

		await override(page, `${other}: 0% 100%;`);
		expect(await background(tile(page))).toBe(original);
		await override(page, `${token}: 0% 100%;`);
		await expect(tile(page)).toHaveCSS('background-color', WHITE);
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
	});
}

function background(element: Locator): Promise<string> {
	return element.evaluate((node) => getComputedStyle(node).backgroundColor);
}
