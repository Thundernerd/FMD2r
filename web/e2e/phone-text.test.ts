import { expect, test, type Page } from '@playwright/test';

/** What a select's arrow takes of its width, in px. */
const ARROW = 16;

/** The shown placeholders and selected options that are wider than their field. */
const cutOff = (page: Page) =>
	page.evaluate((arrow) => {
		const context = document.createElement('canvas').getContext('2d')!;
		const fields = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
			'input[placeholder], select'
		);
		return [...fields].flatMap((field) => {
			if (!field.checkVisibility()) return [];
			const select = field instanceof HTMLSelectElement;
			const text = select ? (field.selectedOptions[0]?.label ?? '') : field.placeholder;
			const style = getComputedStyle(field);
			context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
			const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
			const room = field.clientWidth - padding - (select ? arrow : 0);
			return context.measureText(text).width > room ? [text] : [];
		});
	}, ARROW);

for (const width of [360, 375]) {
	test(`placeholders and selected options fit at ${width}px`, async ({ page }, info) => {
		test.skip(info.project.name !== 'phone', 'only a phone is this narrow');
		await page.setViewportSize({ width, height: 740 });
		const series = '/series?module=mangadex&link=%2Ftitle%2Fabc123%2Ffrieren';
		for (const path of ['/', '/discover', '/queue', series, '/settings', '/system']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await expect(page.getByPlaceholder('Paste a manga URL')).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await expect.poll(() => cutOff(page), path).toEqual([]);
		}

		await page.goto('/');
		const sort = page.getByRole('combobox', { name: 'Sort' });
		for (const label of ['New chapters', 'Last updated']) {
			await sort.selectOption({ label });
			expect(await cutOff(page)).toEqual([]);
		}
	});
}

test('the inbox stays on screen beside the Log out button', async ({ page }, info) => {
	test.skip(info.project.name !== 'phone', 'only a phone is this narrow');
	await page.addInitScript(() => sessionStorage.setItem('fmd2r.mock.password', 'hunter2'));
	await page.goto('/');
	const login = page.getByRole('form', { name: 'Log in' });
	await login.getByLabel('Password').fill('hunter2');
	await login.getByRole('button', { name: 'Log in' }).click();
	await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
	expect(await cutOff(page)).toEqual([]);

	await page.getByRole('button', { name: /^Inbox/ }).click();
	await expect(page.getByRole('dialog', { name: 'Inbox' })).toBeInViewport({ ratio: 1 });
});
