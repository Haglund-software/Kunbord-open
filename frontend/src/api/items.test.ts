import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./client";
import { moveItems } from "./items";

vi.mock("./client", () => ({
	api: { patch: vi.fn(async () => {}), put: vi.fn(async () => {}) },
}));

const patch = vi.mocked(api.patch);
const put = vi.mocked(api.put);

const move = (ids: Array<string>, afterItemId: string | null) =>
	moveItems({ ids, workspaceId: "ws-1", targetBoardId: "done", afterItemId });

/** The bulk request for `items`, with the item each one goes after. */
const bulk = (items: Array<[id: string, afterItemId: string | null]>) => [
	"api/item/bulk",
	{
		json: {
			workspaceId: "ws-1",
			items: items.map(([id, afterItemId]) => ({
				id,
				targetBoardId: "done",
				afterItemId,
			})),
		},
	},
];

describe("moveItems", () => {
	const many = Array.from({ length: 150 }, (_, i) => `item-${i}`);

	beforeEach(() => {
		patch.mockClear();
		put.mockClear();
	});

	it("puts each item after the one before it", async () => {
		await move(["a", "b", "c"], "above");
		expect(patch.mock.calls).toEqual([
			bulk([
				["a", "above"],
				["b", "a"],
				["c", "b"],
			]),
		]);
	});

	it("moves one item with the request for one", async () => {
		await move(["a"], "above");
		expect(put).toHaveBeenCalledExactlyOnceWith("api/item/a/move", {
			json: {
				workspaceId: "ws-1",
				targetBoardId: "done",
				afterItemId: "above",
			},
		});
		expect(patch).not.toHaveBeenCalled();
	});

	it("goes on after the last one when they don't fit in one request", async () => {
		await move(many, null);

		const items = many.map((id, i): [string, string | null] => [
			id,
			many[i - 1] ?? null,
		]);
		expect(patch.mock.calls).toEqual([
			bulk(items.slice(0, 100)),
			bulk(items.slice(100)),
		]);
	});

	it("stops at a request that fails", async () => {
		patch.mockRejectedValueOnce(new Error("refused"));
		await expect(move(many, null)).rejects.toThrow("refused");
		expect(patch).toHaveBeenCalledTimes(1);
	});
});
