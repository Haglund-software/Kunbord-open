import { fireEvent, waitFor, within } from "@testing-library/react";
import { expect, vi } from "vitest";

/** What an open select uses and jsdom lacks. Call it in `beforeEach`, and `vi.unstubAllGlobals` in `afterEach`. */
export function stubSelectApis() {
	Element.prototype.scrollTo ??= () => {};
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
}

/** Opens the select and returns its list: a page with several selects has as many lists. */
export async function openSelect(trigger: HTMLElement) {
	fireEvent.click(trigger);
	await waitFor(() =>
		expect(trigger.getAttribute("aria-expanded")).toBe("true"),
	);
	const list = document.getElementById(
		trigger.getAttribute("aria-controls") ?? "",
	);
	if (!list) throw new Error(`${trigger.ariaLabel} has no list`);
	return within(list);
}

/** Presses the keys that pick another value of a closed select, and waits for as long as a save would need to start. */
export async function pressKeysWhileClosed(
	trigger: HTMLElement,
	firstLetterOfAnOption: string,
) {
	trigger.focus();
	for (const key of ["ArrowRight", "End", firstLetterOfAnOption]) {
		fireEvent.keyDown(trigger, { key });
	}
	await new Promise((resolve) => setTimeout(resolve, 50));
}
