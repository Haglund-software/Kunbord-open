import { describe, expect, it } from "vitest";
import type {
	ItemEditBaseline,
	ItemEditDraft,
} from "@/components/item/itemEditChanges";
import { countItemEditChanges } from "@/components/item/itemEditChanges";
import { Priorities } from "@/lib/types/item";

const baseline: ItemEditBaseline = {
	name: "Write notes",
	description: "Draft the notes",
	priority: Priorities.Medium,
	categoryId: "cat-1",
	assigneeUserId: "user-1",
};

function draft(overrides: Partial<ItemEditDraft> = {}): ItemEditDraft {
	return {
		name: baseline.name,
		description: baseline.description,
		priority: baseline.priority,
		categoryId: baseline.categoryId,
		assigneeUserId: baseline.assigneeUserId,
		trackAssignee: true,
		moveToBoardId: null,
		...overrides,
	};
}

describe("countItemEditChanges", () => {
	it("counts nothing when the draft matches the stored item", () => {
		expect(countItemEditChanges(baseline, draft())).toBe(0);
	});

	it("ignores surrounding whitespace on the name", () => {
		expect(
			countItemEditChanges(baseline, draft({ name: "  Write notes  " })),
		).toBe(0);
	});

	it("counts a renamed item as one change", () => {
		expect(
			countItemEditChanges(baseline, draft({ name: "Publish notes" })),
		).toBe(1);
	});

	it("counts a description edit as one change", () => {
		expect(
			countItemEditChanges(baseline, draft({ description: "Final notes" })),
		).toBe(1);
	});

	it("counts name and description separately", () => {
		expect(
			countItemEditChanges(
				baseline,
				draft({ name: "Publish notes", description: "Final notes" }),
			),
		).toBe(2);
	});

	it("counts priority, category, assignee, and a board move", () => {
		expect(
			countItemEditChanges(
				baseline,
				draft({
					priority: Priorities.High,
					categoryId: null,
					assigneeUserId: null,
					moveToBoardId: "board-2",
				}),
			),
		).toBe(4);
	});

	it("does not count assignee on a private workspace", () => {
		expect(
			countItemEditChanges(
				baseline,
				draft({ assigneeUserId: null, trackAssignee: false }),
			),
		).toBe(0);
	});
});
