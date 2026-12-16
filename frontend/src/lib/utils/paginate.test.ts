import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";

describe("paginate", () => {
	const items = Array.from({ length: 5 }, (_, i) => `item-${i}`);

	it("returns the requested page and its range", () => {
		const page = paginate(items, 1, 2);
		expect(page.items).toEqual(["item-2", "item-3"]);
		expect(page).toMatchObject({ pageIndex: 1, pageCount: 3, from: 3, to: 4 });
	});

	it("clamps a page index past the end", () => {
		const page = paginate(items, 9, 2);
		expect(page.items).toEqual(["item-4"]);
		expect(page.pageIndex).toBe(2);
	});

	it("handles an empty list", () => {
		expect(paginate<string>([], 0, 2)).toMatchObject({
			items: [],
			pageIndex: 0,
			pageCount: 1,
			from: 0,
			to: 0,
			total: 0,
		});
	});
});
