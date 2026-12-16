import { describe, expect, it } from "vitest";
import type { Board } from "@/lib/types/board";
import {
	ARCHIVE_DESTINATION,
	buildNewItemDestinations,
	resolveDefaultDestination,
} from "./newItemDestinations";

function board(id: string, name: string): Board {
	return {
		id,
		name,
		description: "",
		previousBoard: null,
		boardColorId: "c",
		boardColor: { id: "c", name: "Blue", hexCode: "#0000ff" },
		items: [],
	};
}

const boards = [board("a", "Backlog"), board("b", "Doing"), board("c", "Done")];

function options(
	overrides: Partial<Parameters<typeof buildNewItemDestinations>[0]> = {},
) {
	return buildNewItemDestinations({
		boards,
		canAddToBoards: true,
		canAddToArchive: true,
		archiveLabel: "Archive",
		...overrides,
	});
}

describe("buildNewItemDestinations", () => {
	it("lists boards in order followed by the archive", () => {
		expect(options().map((o) => o.value)).toEqual([
			"a",
			"b",
			"c",
			ARCHIVE_DESTINATION,
		]);
	});

	it("omits the archive without archive permission", () => {
		expect(options({ canAddToArchive: false }).some((o) => o.isArchive)).toBe(
			false,
		);
	});

	it("omits the boards without edit permission", () => {
		expect(options({ canAddToBoards: false }).map((o) => o.value)).toEqual([
			ARCHIVE_DESTINATION,
		]);
	});
});

describe("resolveDefaultDestination", () => {
	it("prefers the board of the trigger", () => {
		expect(resolveDefaultDestination(options(), "b")).toBe("b");
	});

	it("falls back to the first board without a hint", () => {
		expect(resolveDefaultDestination(options())).toBe("a");
	});

	it("falls back to the first board when the hint is unknown", () => {
		expect(resolveDefaultDestination(options(), "missing")).toBe("a");
	});

	it("falls back to the archive without any board", () => {
		expect(resolveDefaultDestination(options({ boards: [] }), "a")).toBe(
			ARCHIVE_DESTINATION,
		);
	});

	it("returns null when there is nowhere to add", () => {
		expect(resolveDefaultDestination([])).toBeNull();
	});
});
