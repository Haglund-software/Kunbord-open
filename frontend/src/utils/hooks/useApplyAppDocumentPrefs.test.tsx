// @vitest-environment jsdom

import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { UserPreferences } from "@/lib/types/userPreferences";
import {
	AppTheme,
	DEFAULT_USER_PREFERENCES,
} from "@/lib/types/userPreferences";
import { useApplyAppDocumentPrefs } from "./useApplyAppDocumentPrefs";

/** Every theme written to localStorage, by any tab. */
let written: Array<string>;

beforeAll(() => {
	// jsdom has no matchMedia; next-themes reads the system's theme from it.
	window.matchMedia ??= (query) => ({
		matches: false,
		media: query,
		onchange: null,
		addEventListener: () => {},
		removeEventListener: () => {},
		addListener: () => {},
		removeListener: () => {},
		dispatchEvent: () => false,
	});
});

beforeEach(() => {
	written = [];
	const setItem = Storage.prototype.setItem;
	vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
		this: Storage,
		key,
		newValue,
	) {
		setItem.call(this, key, newValue);
		written.push(newValue);
		// A browser tells the other tabs a moment later.
		setTimeout(() =>
			window.dispatchEvent(new StorageEvent("storage", { key, newValue })),
		);
	});
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	localStorage.clear();
	document.documentElement.className = "";
});

/** Opens Kunbord in a tab that has these preferences in its cache. */
const openTab = (theme: AppTheme) =>
	renderHook(
		(preferences: UserPreferences) =>
			useApplyAppDocumentPrefs(preferences, "user-1"),
		{
			initialProps: { ...DEFAULT_USER_PREFERENCES, theme },
			wrapper: ({ children }: { children: ReactNode }) => (
				<ThemeProvider attribute="class">{children}</ThemeProvider>
			),
		},
	);

const shownTheme = () => document.documentElement.className;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("the user's theme", () => {
	it("settles when two tabs know different preferences", async () => {
		openTab(AppTheme.Light);
		await waitFor(() => expect(shownTheme()).toBe("light"));

		openTab(AppTheme.Dark);
		await wait(100);

		expect(written).toEqual(["light", "dark"]);
		expect(shownTheme()).toBe("dark");
	});

	it("changes with the preference, also after another tab changed it", async () => {
		const tab = openTab(AppTheme.Light);
		openTab(AppTheme.Dark);
		await waitFor(() => expect(shownTheme()).toBe("dark"));
		await wait(20);

		tab.rerender({ ...DEFAULT_USER_PREFERENCES, theme: AppTheme.System });
		await waitFor(() => expect(localStorage.getItem("theme")).toBe("system"));

		tab.rerender({ ...DEFAULT_USER_PREFERENCES, theme: AppTheme.Light });
		await waitFor(() => expect(shownTheme()).toBe("light"));
	});
});
