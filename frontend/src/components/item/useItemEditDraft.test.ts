// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useItemEditDraft } from "@/components/item/useItemEditDraft";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";

function makeItem(overrides: Partial<Item> = {}): Item {
	return {
		boardId: "b1",
		description: "desc",
		previousItem: null,
		id: "i1",
		name: "Write notes",
		colorTag: null,
		priority: Priorities.Medium,
		categoryId: null,
		assigneeUserId: null,
		...overrides,
	};
}

function setup() {
	return renderHook(({ item }) => useItemEditDraft(item), {
		initialProps: { item: makeItem() },
	});
}

describe("useItemEditDraft", () => {
	it("freezes the form and reports a conflict when someone else changes an untouched field", () => {
		const { result, rerender } = setup();
		rerender({ item: makeItem({ priority: Priorities.High }) });
		expect(result.current.fieldValue("priority")).toBe(Priorities.Medium);
		expect(result.current.conflicts).toEqual([
			{ field: "priority", theirs: Priorities.High },
		]);
	});

	it("reports a conflict when someone else changes a field the user edited", () => {
		const { result, rerender } = setup();
		act(() => result.current.setField("name", "My title"));
		rerender({ item: makeItem({ name: "Their title" }) });
		expect(result.current.fieldValue("name")).toBe("My title");
		expect(result.current.conflicts).toEqual([
			{ field: "name", theirs: "Their title" },
		]);
	});

	it("has no conflict when the live item still matches the snapshot", () => {
		const { result, rerender } = setup();
		act(() => result.current.setField("name", "My title"));
		rerender({ item: makeItem() });
		expect(result.current.conflicts).toEqual([]);
	});

	it("has no conflict when the user already typed what the other user saved", () => {
		const { result, rerender } = setup();
		act(() => result.current.setField("name", "Same"));
		rerender({ item: makeItem({ name: "Same" }) });
		expect(result.current.conflicts).toEqual([]);
	});

	it("use theirs adopts the live value", () => {
		const { result, rerender } = setup();
		act(() => result.current.setField("name", "My title"));
		rerender({ item: makeItem({ name: "Their title" }) });
		act(() => result.current.acceptTheirs("name"));
		expect(result.current.conflicts).toEqual([]);
		expect(result.current.fieldValue("name")).toBe("Their title");
		expect(result.current.originalOf("name")).toBe("Their title");
	});

	it("keep mine clears the conflict and keeps the value as a change to save", () => {
		const { result, rerender } = setup();
		rerender({ item: makeItem({ priority: Priorities.High }) });
		act(() => result.current.keepMine("priority"));
		expect(result.current.conflicts).toEqual([]);
		expect(result.current.fieldValue("priority")).toBe(Priorities.Medium);
		// Compared against their value, so it counts as a change on save.
		expect(result.current.originalOf("priority")).toBe(Priorities.High);
	});

	it("ignores assignee changes when the assignee is not tracked", () => {
		const { result, rerender } = renderHook(
			({ item }) => useItemEditDraft(item, { trackAssignee: false }),
			{ initialProps: { item: makeItem() } },
		);
		rerender({ item: makeItem({ assigneeUserId: "user-2" }) });
		expect(result.current.conflicts).toEqual([]);
	});

	it("treats a missing assignee as null", () => {
		const { result, rerender } = setup();
		rerender({
			item: makeItem({ assigneeUserId: undefined as unknown as null }),
		});
		expect(result.current.conflicts).toEqual([]);
	});

	it("keeps a cleared (null) field as the user's edit", () => {
		const { result, rerender } = renderHook(
			({ item }) => useItemEditDraft(item),
			{ initialProps: { item: makeItem({ categoryId: "cat-1" }) } },
		);
		act(() => result.current.setField("categoryId", null));
		expect(result.current.fieldValue("categoryId")).toBeNull();
		expect(result.current.originalOf("categoryId")).toBe("cat-1");
		rerender({ item: makeItem({ categoryId: "cat-1" }) });
		expect(result.current.fieldValue("categoryId")).toBeNull();
	});

	it("commit makes the saved values the new starting point", () => {
		const { result, rerender } = setup();
		act(() => result.current.setField("name", "My title "));
		act(() => result.current.commit({ name: "My title" }));
		rerender({ item: makeItem({ name: "My title" }) });
		expect(result.current.conflicts).toEqual([]);
		expect(result.current.originalOf("name")).toBe("My title");
	});
});
