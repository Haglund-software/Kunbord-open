// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingTabs } from "@/components/settings/SettingTabs";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import { en } from "@/i18n/english";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { makeWorkspace } from "@/test/fixtures/workspace";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
// Only the menu is tested here, so every page is just its own id.
vi.mock("@/components/settings/settingsNavConfig", async (importOriginal) => {
	const original =
		await importOriginal<
			typeof import("@/components/settings/settingsNavConfig")
		>();
	return {
		...original,
		TAB_CONTENT: Object.fromEntries(
			Object.keys(original.TAB_CONTENT).map((id) => [
				id,
				() => <p>page {id}</p>,
			]),
		),
	};
});

const t = en.settings.layout;
const CLUB = makeWorkspace({ id: "club", name: "Coffee club" });
const GARDEN = makeWorkspace({ id: "garden", name: "Garden" });

beforeEach(() => {
	// jsdom has none, and the list of workspaces follows its button with one.
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
});

function renderTabs({
	initialTab,
	workspaces = [CLUB, GARDEN],
}: {
	initialTab?: SettingsTabId;
	workspaces?: Array<Workspace>;
} = {}) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
		},
	});
	queryClient.setQueryData(queryKeys.userWorkspaces, workspaces);
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, "club");
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<SettingTabs initialTab={initialTab} />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	return store;
}

// The test has no screen width and so gets the phone layout, where either the menu or a page is hidden.
const tab = (name: string) => screen.getByRole("tab", { name, hidden: true });
const tabList = (name: string) =>
	screen.getByRole("tablist", { name, hidden: true });
const backButton = () => screen.queryByRole("button", { name: t.allSettings });
/** The button that opens the list of workspaces. */
const SELECTOR = /^Workspace: /;

/** Picks a workspace from the list that the selector opens. */
async function switchTo(selector: HTMLElement, name: string) {
	await act(async () => {
		selector.focus();
		fireEvent.click(selector);
	});
	await act(async () => {
		fireEvent.click(
			await screen.findByRole("menuitem", { name: new RegExp(name) }),
		);
	});
}

describe("the workspace selector in the menu", () => {
	it("switches the workspace", async () => {
		const store = renderTabs();
		const selector = screen.getByRole("button", { name: SELECTOR });
		expect(selector.textContent).toContain("Coffee club");

		await switchTo(selector, "Garden");
		expect(store.get(SelectedWorkspaceIdAtom)).toBe("garden");
		expect(
			screen.getByRole("button", { name: SELECTOR }).textContent,
		).toContain("Garden");
	});

	it("only says which workspace it is when there is no other", () => {
		renderTabs({ workspaces: [CLUB] });
		expect(screen.getByText("Coffee club")).toBeTruthy();
		expect(screen.queryByRole("button", { name: SELECTOR })).toBeNull();
	});

	it("is not in a list of tabs", () => {
		renderTabs();
		const selector = screen.getByRole("button", { name: SELECTOR });
		expect(selector.closest("[role=tablist]")).toBeNull();
		for (const name of [t.global, t.workspaceSpecific]) {
			const list = tabList(name);
			for (const child of list.querySelectorAll("[role]")) {
				expect(["tab", "presentation"]).toContain(child.getAttribute("role"));
			}
		}
	});

	it("keeps its keys from the tabs", () => {
		renderTabs({ initialTab: "profile" });
		const selector = screen.getByRole("button", {
			name: SELECTOR,
			hidden: true,
		});
		selector.focus();
		fireEvent.keyDown(selector, { key: "End" });
		expect(tab(t.profile).getAttribute("aria-selected")).toBe("true");
		expect(document.activeElement).toBe(selector);
	});
});

describe("the tabs", () => {
	it("are two named lists that the arrow keys go through as one", async () => {
		renderTabs({ initialTab: "users" });
		const last = tab(t.users);
		const first = tab(t.manageBoards);
		expect(tabList(t.global).contains(last)).toBe(true);
		expect(tabList(t.workspaceSpecific).contains(first)).toBe(true);

		await act(async () => last.focus());
		fireEvent.keyDown(last, { key: "ArrowDown" });
		await waitFor(() => expect(document.activeElement).toBe(first));
	});

	it("open their page at the top", async () => {
		renderTabs({ initialTab: "profile" });
		const box = screen.getByRole("tabpanel").parentElement as HTMLElement;
		box.scrollTop = 300;

		await act(async () => void fireEvent.click(tab(t.account)));
		expect(screen.getByText("page account")).toBeTruthy();
		expect(box.scrollTop).toBe(0);
	});
});

describe("the bar on phones", () => {
	const bar = () => backButton()?.parentElement as HTMLElement;

	it("has the workspace on a page about one workspace", async () => {
		const store = renderTabs({ initialTab: "categories" });
		await switchTo(
			within(bar()).getByRole("button", { name: SELECTOR }),
			"Garden",
		);
		expect(store.get(SelectedWorkspaceIdAtom)).toBe("garden");
		expect(screen.getByText("page categories")).toBeTruthy();
	});

	it("has no workspace on the other pages", () => {
		renderTabs({ initialTab: "profile" });
		expect(within(bar()).getAllByRole("button")).toEqual([backButton()]);
	});

	it("leads back to the menu, which has nothing to go back to", () => {
		renderTabs({ initialTab: "categories" });
		fireEvent.click(backButton() as HTMLElement);
		expect(backButton()).toBeNull();
		expect(screen.getByRole("tab", { name: t.categories })).toBeTruthy();
	});
});
