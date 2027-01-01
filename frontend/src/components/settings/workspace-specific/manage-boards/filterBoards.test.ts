import { describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/translations";
import type { BoardSummary } from "@/lib/types/board";
import { filterBoards } from "./filterBoards";

const board = (
	name: string,
	description?: string,
	color?: string,
): BoardSummary => ({
	id: name,
	name,
	description,
	previousBoard: null,
	boardColor: color ? { id: color, name: color, hexCode: "#000000" } : null,
	itemCount: 0,
});

const boards = [
	board("To do", "Things to pick up", "Blue"),
	board("Review", "Waiting for a colleague", "Purple"),
	board("Ærend", undefined, "Red"),
	board("Later"),
];

const found = (query: string, locale: Locale = "no") =>
	filterBoards(boards, query, locale).map((b) => b.name);

describe("filterBoards", () => {
	it("finds boards by name, description and colour", () => {
		expect(found("review")).toEqual(["Review"]);
		expect(found("pick up")).toEqual(["To do"]);
		expect(found("lilla")).toEqual(["Review"]);
		expect(found("purple", "en")).toEqual(["Review"]);
	});

	it("ignores case and the spaces around the query", () => {
		expect(found("  æREND ")).toEqual(["Ærend"]);
	});

	it("keeps the order of the boards that match", () => {
		expect(found("re")).toEqual(["Review", "Ærend"]);
	});

	it("finds nothing when no board matches", () => {
		expect(found("green")).toEqual([]);
	});

	it("returns every board without a query", () => {
		expect(filterBoards(boards, "", "en")).toBe(boards);
		expect(filterBoards(boards, "   ", "en")).toBe(boards);
	});
});
