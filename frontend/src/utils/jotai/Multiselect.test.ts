// @vitest-environment jsdom

import { createStore } from "jotai";
import { afterEach, describe, expect, it } from "vitest";
import {
	clearSelectionAtom,
	LEGACY_MULTISELECT_MODE_KEY,
	multiselectModeAtom,
	selectedItemIdsAtom,
	setItemsSelectedAtom,
	toggleItemSelectionAtom,
} from "./Multiselect";

describe("multiselectModeAtom", () => {
	afterEach(() => localStorage.clear());

	it("starts off and removes the value an older build saved", () => {
		localStorage.setItem(LEGACY_MULTISELECT_MODE_KEY, "true");
		const store = createStore();
		const unsubscribe = store.sub(multiselectModeAtom, () => {});

		expect(store.get(multiselectModeAtom)).toBe(false);
		expect(localStorage.getItem(LEGACY_MULTISELECT_MODE_KEY)).toBeNull();
		unsubscribe();
	});

	it("is not saved to localStorage when turned on", () => {
		const store = createStore();
		store.set(multiselectModeAtom, true);

		expect(store.get(multiselectModeAtom)).toBe(true);
		expect(localStorage.getItem(LEGACY_MULTISELECT_MODE_KEY)).toBeNull();
	});
});

describe("selection", () => {
	it("toggles one item on and off", () => {
		const store = createStore();
		store.set(toggleItemSelectionAtom, "item-1");
		expect(store.get(selectedItemIdsAtom)).toEqual(new Set(["item-1"]));

		store.set(toggleItemSelectionAtom, "item-1");
		expect(store.get(selectedItemIdsAtom).size).toBe(0);
	});

	it("selects and deselects several items without touching others", () => {
		const store = createStore();
		store.set(toggleItemSelectionAtom, "kept");

		store.set(setItemsSelectedAtom, ["a", "b"], true);
		expect(store.get(selectedItemIdsAtom)).toEqual(new Set(["kept", "a", "b"]));

		store.set(setItemsSelectedAtom, ["a", "b"], false);
		expect(store.get(selectedItemIdsAtom)).toEqual(new Set(["kept"]));
	});

	it("clears every item", () => {
		const store = createStore();
		store.set(toggleItemSelectionAtom, "item-1");
		store.set(toggleItemSelectionAtom, "item-2");

		store.set(clearSelectionAtom);
		expect(store.get(selectedItemIdsAtom).size).toBe(0);
	});
});
