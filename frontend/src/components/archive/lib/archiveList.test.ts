import { describe, expect, it } from "vitest";
import type { ArchivedItem } from "@/lib/types/archive";
import { Priorities } from "@/lib/types/item";
import { filterArchivedItems, sortArchivedItems } from "./archiveList";

function makeItem(
	id: string,
	overrides: Partial<ArchivedItem> = {},
): ArchivedItem {
	return {
		id,
		name: id,
		description: "",
		priority: Priorities.None,
		categoryId: null,
		assigneeUserId: null,
		sourceBoardName: null,
		archivedByUserId: null,
		archivedAt: "2026-10-01T10:00:00Z",
		...overrides,
	};
}

const ids = (items: Array<ArchivedItem>) => items.map((item) => item.id);

describe("filterArchivedItems", () => {
	const items = [
		makeItem("Release notes", { description: "Draft for v2" }),
		makeItem("Invoice", { sourceBoardName: "Done" }),
		makeItem("Other"),
	];

	it("returns everything for a blank query", () => {
		expect(ids(filterArchivedItems(items, "  ", "en"))).toEqual([
			"Release notes",
			"Invoice",
			"Other",
		]);
	});

	it("matches name, description and board without case", () => {
		expect(ids(filterArchivedItems(items, "RELEASE", "en"))).toEqual([
			"Release notes",
		]);
		expect(ids(filterArchivedItems(items, "v2", "en"))).toEqual([
			"Release notes",
		]);
		expect(ids(filterArchivedItems(items, "done", "en"))).toEqual(["Invoice"]);
	});
});

describe("sortArchivedItems", () => {
	const items = [
		makeItem("b", {
			archivedAt: "2026-10-02T10:00:00Z",
			priority: Priorities.Low,
		}),
		makeItem("a", {
			archivedAt: "2026-10-03T10:00:00Z",
			priority: Priorities.High,
		}),
		makeItem("c", {
			archivedAt: "2026-10-01T10:00:00Z",
			priority: Priorities.High,
		}),
	];

	it("sorts by archived date", () => {
		expect(ids(sortArchivedItems(items, "newest", "en"))).toEqual([
			"a",
			"b",
			"c",
		]);
		expect(ids(sortArchivedItems(items, "oldest", "en"))).toEqual([
			"c",
			"b",
			"a",
		]);
	});

	it("sorts by name", () => {
		expect(ids(sortArchivedItems(items, "name", "en"))).toEqual([
			"a",
			"b",
			"c",
		]);
	});

	it("sorts by priority, newest first within a priority", () => {
		expect(ids(sortArchivedItems(items, "priority", "en"))).toEqual([
			"a",
			"c",
			"b",
		]);
	});

	it("does not mutate the input", () => {
		sortArchivedItems(items, "name", "en");
		expect(ids(items)).toEqual(["b", "a", "c"]);
	});
});
