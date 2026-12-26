// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCardInteraction } from "./cardInteraction";

const board = vi.hoisted(() => ({ canEditItems: true, multiselect: false }));

vi.mock("../BoardSettings", () => ({
	useBoardSettings: () => ({ canEditItems: board.canEditItems }),
	useBoardMultiselect: () => board.multiselect,
}));

const interaction = () => renderHook(useCardInteraction).result.current;

describe("useCardInteraction", () => {
	beforeEach(() => {
		board.canEditItems = true;
		board.multiselect = false;
	});

	it("drags cards a user can edit", () => {
		expect(interaction()).toBe("drag");
	});

	it("selects in multiselect", () => {
		board.multiselect = true;
		expect(interaction()).toBe("select");
	});

	it("is read-only without edit access", () => {
		board.canEditItems = false;
		expect(interaction()).toBe("static");
	});
});
