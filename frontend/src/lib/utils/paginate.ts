export interface Page<T> {
	items: Array<T>;
	/** Zero-based page index, clamped to the last page. */
	pageIndex: number;
	pageCount: number;
	/** 1-based position of the first and last item on the page, 0 when empty. */
	from: number;
	to: number;
	total: number;
}

export function paginate<T>(
	items: ReadonlyArray<T>,
	pageIndex: number,
	pageSize: number,
): Page<T> {
	const total = items.length;
	const pageCount = Math.max(1, Math.ceil(total / pageSize));
	const index = Math.min(Math.max(0, pageIndex), pageCount - 1);
	const start = index * pageSize;
	const pageItems = items.slice(start, start + pageSize);
	return {
		items: pageItems,
		pageIndex: index,
		pageCount,
		from: total === 0 ? 0 : start + 1,
		to: start + pageItems.length,
		total,
	};
}
