import { GROUPS, type QueueFilter } from '#lib/queue.svelte.ts';

/** The filter as the Queue page's query string (without `?`); empty for no filter. */
export function filterQuery(filter: QueueFilter): string {
	const values = { ...filter, status: filter.status === 'all' ? '' : filter.status };
	return new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString();
}

/** The filter in a query string written by {@link filterQuery}; unknown values are dropped. */
export function filterFromQuery(query: Pick<URLSearchParams, 'get'>): QueueFilter {
	const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '');
	return {
		text: query.get('text') ?? '',
		status: GROUPS.find((g) => g.key === query.get('status'))?.key ?? 'all',
		from: day(query.get('from')),
		to: day(query.get('to'))
	};
}
