import { describe, expect, it } from 'vitest';
import { filterFromQuery, filterQuery } from '#lib/queue-filter.ts';
import { QueueStore } from '#lib/queue.svelte.ts';

describe('the filter in the URL', () => {
	const read = (query: string) => filterFromQuery(new URLSearchParams(query));

	it('is empty without a filter', () => {
		expect(filterQuery(new QueueStore().filter)).toBe('');
	});

	it('reads back as it was written', () => {
		const filter = { text: 'blue', status: 'stopped', from: '2026-10-01', to: '' } as const;
		expect(read(filterQuery(filter))).toEqual(filter);
	});

	it('drops values the Queue does not know', () => {
		expect(read('status=nonsense&from=yesterday')).toEqual(read(''));
	});
});
