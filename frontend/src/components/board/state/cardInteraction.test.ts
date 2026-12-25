// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { openSearchAtom } from "./boardSearch";
import { cardInteraction, useCardInteraction } from "./cardInteraction";

vi.mock("../BoardSettings", () => ({
	useBoardSettings: () => ({ canEditItems: true }),
	useBoardMultiselect: () => false,
}));

describe("cardInteraction", () => {
	const editable = {
		multiselect: false,
		searchOpen: false,
		canEditItems: true,
	};

	it("drags cards a user can edit", () => {
		expect(cardInteraction(editable)).toBe("drag");
	});

	it("selects in multiselect, before anything else", () => {
		expect(
			cardInteraction({ ...editable, multiselect: true, searchOpen: true }),
		).toBe("select");
	});

	it("pauses drags while the board's search is open", () => {
		expect(cardInteraction({ ...editable, searchOpen: true })).toBe("paused");
	});

	it("is read-only without edit access", () => {
		expect(cardInteraction({ ...editable, canEditItems: false })).toBe(
			"static",
		);
	});
});

describe("useCardInteraction", () => {
	it("pauses only the board whose search is open", () => {
		const store = createStore();
		store.set(openSearchAtom, "open");
		const { result } = renderHook(
			() => [useCardInteraction("open"), useCardInteraction("other")],
			{
				wrapper: ({ children }: { children: ReactNode }) =>
					createElement(JotaiProvider, { store }, children),
			},
		);
		expect(result.current).toEqual(["paused", "drag"]);
	});
});
