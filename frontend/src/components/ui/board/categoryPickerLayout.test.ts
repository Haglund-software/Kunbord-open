import { describe, expect, it } from "vitest";
import type { Category } from "@/lib/types/category";
import {
	CATEGORY_PICKER_COLUMNS,
	getCategoryColumnSpan,
	getCategoryLayoutItems,
	shouldWrapCategoryName,
	TALL_CATEGORY_NAME_LENGTH,
} from "./categoryPickerLayout";

function cat(id: string, name: string): Category {
	return { id, name };
}

describe("getCategoryColumnSpan", () => {
	it("maps Bug and Suggestions to a 4+7 row", () => {
		expect(getCategoryColumnSpan("Bug")).toBe(4);
		expect(getCategoryColumnSpan("Suggestions")).toBe(7);
	});

	it("gives full width to names of 30+ characters", () => {
		expect(getCategoryColumnSpan("a".repeat(TALL_CATEGORY_NAME_LENGTH))).toBe(
			CATEGORY_PICKER_COLUMNS,
		);
		expect(getCategoryColumnSpan("a".repeat(40))).toBe(CATEGORY_PICKER_COLUMNS);
	});
});

describe("getCategoryLayoutItems", () => {
	it("places Bug and Suggestions on the same row", () => {
		const items = getCategoryLayoutItems([
			cat("1", "Bug"),
			cat("2", "Suggestions"),
		]);
		expect(items[0]).toMatchObject({ row: 0, col: 0, span: 4 });
		expect(items[1]).toMatchObject({ row: 0, col: 4, span: 7 });
	});

	it("wraps a name that does not fit remaining columns", () => {
		const items = getCategoryLayoutItems([
			cat("1", "Suggestions"),
			cat("2", "Suggestions"),
		]);
		expect(items[0]).toMatchObject({ row: 0, col: 0, span: 7 });
		expect(items[1]).toMatchObject({ row: 1, col: 0, span: 7 });
	});
});

describe("shouldWrapCategoryName", () => {
	it("keeps partial-row names on one line", () => {
		expect(shouldWrapCategoryName("Suggestions", 7)).toBe(false);
	});

	it("wraps full-row names that have a space or are long", () => {
		expect(shouldWrapCategoryName("In progress", CATEGORY_PICKER_COLUMNS)).toBe(
			true,
		);
		expect(
			shouldWrapCategoryName("a".repeat(19), CATEGORY_PICKER_COLUMNS),
		).toBe(true);
	});
});
