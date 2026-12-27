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

/** The top bar is one line high, with the name, the URL field and the Inbox beside each other. */
async function expectOneLineBar(page: Page) {
	const bar = await page.getByRole('banner').boundingBox();
	expect(bar?.height).toBe(53);
	const middles = await Promise.all(
		[
			page.getByRole('link', { name: 'FMD2r' }),
			urlField(page),
			page.getByRole('button', { name: /^Inbox/ })
		].map(async (part) => {
			const box = (await part.boundingBox())!;
			return box.y + box.height / 2;
		})
	);
	expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(3);
}

const urlField = (page: Page) => page.getByRole('textbox', { name: 'Manga URL' });
const addButton = (page: Page) => page.getByRole('button', { name: 'Add', exact: true });
const FRIEREN = 'https://mangadex.org/title/abc123/frieren';
const FRIEREN_PAGE = '/series?module=mangadex&link=%2Ftitle%2Fabc123%2Ffrieren';

for (const width of [360, 375]) {
	test(`placeholders and selected options fit at ${width}px`, async ({ page }, info) => {
		test.skip(info.project.name !== 'phone', 'only a phone is this narrow');
		await page.setViewportSize({ width, height: 740 });
		for (const path of ['/', '/discover', '/queue', FRIEREN_PAGE, '/settings', '/system']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await expect(page.getByPlaceholder('Paste a manga URL')).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			// Two digits, the most the unread count is likely to reach.
			await page.locator('header .badge').evaluate((badge) => (badge.textContent = '42'));
			await expect.poll(() => cutOff(page), path).toEqual([]);
			await expectOneLineBar(page);
		}

		await page.goto('/');
		const sort = page.getByRole('combobox', { name: 'Sort' });
		for (const label of ['New chapters', 'Last updated']) {
			await sort.selectOption({ label });
			expect(await cutOff(page)).toEqual([]);
		}
	});
}

for (const width of [360, 375]) {
	test(`with a password set the URL field still fits at ${width}px`, async ({ page }, info) => {
		test.skip(info.project.name !== 'phone', 'only a phone is this narrow');
		await page.setViewportSize({ width, height: 740 });
		await page.addInitScript(() => sessionStorage.setItem('fmd2r.mock.password', 'hunter2'));
		await page.goto('/');
		const login = page.getByRole('form', { name: 'Log in' });
		await login.getByLabel('Password').fill('hunter2');
		await login.getByRole('button', { name: 'Log in' }).click();
		await expect(page.getByPlaceholder('Paste a manga URL')).toBeVisible();
		await page.locator('header .badge').evaluate((badge) => (badge.textContent = '42'));
		expect(await cutOff(page)).toEqual([]);
		await expectOneLineBar(page);

		await page.getByRole('button', { name: /^Inbox/ }).click();
		await expect(page.getByRole('dialog', { name: 'Inbox' })).toBeInViewport({ ratio: 1 });
	});
}

test('at the largest text size the URL field has a shorter placeholder', async ({ page }, info) => {
	test.skip(info.project.name !== 'phone', 'only a phone is this narrow');
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('/');
	await expect(page.getByPlaceholder('Paste a manga URL')).toBeVisible();
	await page.evaluate(() => document.documentElement.style.setProperty('--text-scale', '1.3'));
	await expect(urlField(page)).toHaveAttribute('placeholder', 'Paste URL');
	await expect.poll(() => cutOff(page)).toEqual([]);
});

test('the Add button is inside the URL field, on a phone only once it has text', async ({
	page
}, info) => {
	await page.goto('/');
	const box = page.locator('form', { has: urlField(page) });
	const add = addButton(page);
	const phone = info.project.name === 'phone';
	await expect(urlField(page)).toBeVisible();
	await expect(add).toBeVisible({ visible: !phone });
	const empty = await box.boundingBox();

	await urlField(page).fill(FRIEREN);
	await expect(add).toBeVisible();
	expect(await box.boundingBox()).toEqual(empty);
	if (phone) await expectOneLineBar(page);

	// Typed text ends where the button starts, and the button ends at the box's edge.
	const [text, button] = [(await urlField(page).boundingBox())!, (await add.boundingBox())!];
	expect(text.x + text.width).toBeLessThanOrEqual(button.x);
	expect(button.x + button.width).toBeCloseTo(empty!.x + empty!.width - 1, 0);
	expect(button.width).toBeGreaterThanOrEqual(44);

	await urlField(page).fill('');
	await expect(add).toBeVisible({ visible: !phone });
});

test.describe('adding by URL on a touch screen', () => {
	test.use({ hasTouch: true });

	test('a tap on Add opens the series', async ({ page }) => {
		await page.goto('/');
		await urlField(page).fill(FRIEREN);
		await addButton(page).tap();
		await expect(page).toHaveURL(FRIEREN_PAGE);
	});

	test('Enter opens the series', async ({ page }) => {
		await page.goto('/');
		await urlField(page).fill(FRIEREN);
		await urlField(page).press('Enter');
		await expect(page).toHaveURL(FRIEREN_PAGE);
	});
});
