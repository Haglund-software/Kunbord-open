import type { Category } from "@/lib/types/category";

export const CATEGORY_PICKER_COLUMNS = 12;
export const TALL_CATEGORY_NAME_LENGTH = 30;

export interface CategoryLayoutItem {
	category: Category;
	row: number;
	col: number;
	span: number;
}

export function getCategoryColumnSpan(categoryName: string) {
	const length = categoryName.length;
	if (length <= 5) return 4;
	if (length <= 8) return 6;
	if (length <= 12) return 7;
	if (length <= 18) return 10;
	return CATEGORY_PICKER_COLUMNS;
}

export function getCategoryLayoutItems(
	categories: Array<Category>,
): Array<CategoryLayoutItem> {
	let row = 0;
	let col = 0;

	return categories.map((category) => {
		const span = getCategoryColumnSpan(category.name);

		if (col + span > CATEGORY_PICKER_COLUMNS) {
			row += 1;
			col = 0;
		}

		const item = { category, row, col, span };
		col += span;
		if (col >= CATEGORY_PICKER_COLUMNS) {
			row += 1;
			col = 0;
		}

		return item;
	});
}

/** Two-line wrap only on a full row, and only when the name can break naturally or is long. */
export function shouldWrapCategoryName(name: string, span: number) {
	if (span < CATEGORY_PICKER_COLUMNS) return false;
	if (/[\s-]/.test(name)) return true;
	return name.length >= 19;
}
