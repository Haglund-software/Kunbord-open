// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchQueryAtom } from "@/components/board/state/boardSearch";
import { LAST_SETTINGS_TAB_KEY } from "@/components/settings/lastSettingsTab";
import {
	NO_ANALYTICS,
	PRIVACY_CHOICES_KEY,
	savePrivacyChoices,
} from "@/lib/consent/privacyChoices";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	multiselectModeAtom,
	selectedItemIdsAtom,
	toggleItemSelectionAtom,
} from "@/utils/jotai/Multiselect";
import {
	appViewSelectorAtom,
	boardViewModeAtom,
} from "@/utils/jotai/PrivateBoards";
import { WorkspaceAccessAtom } from "@/utils/jotai/WorkspaceAccessAtom";
import {
	clearSignedInState,
	useClearSignedInStateOnSignOut,
} from "./signOutCleanup";

let auth: { isLoaded: boolean; userId: string | null } = {
	isLoaded: true,
	userId: "user_a",
};

vi.mock("@/lib/auth/session", () => ({
	sessionQuery: { queryKey: ["session"] },
	useAuth: () => auth,
}));

function signedInState() {
	const queryClient = new QueryClient();
	queryClient.setQueryData(["userWorkspaces"], [{ id: "ws-a" }]);
	queryClient.setQueryData(["boards", "ws-a"], []);

	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, "ws-a");
	store.set(appViewSelectorAtom, "archive");
	store.set(boardViewModeAtom, "table");
	store.set(multiselectModeAtom, true);
	store.set(toggleItemSelectionAtom, "board-1", "item-1");
	store.set(WorkspaceAccessAtom, [{} as WorkspaceAccess]);
	localStorage.setItem(LAST_SETTINGS_TAB_KEY, "account");

	// Device-level choices that must survive sign-out.
	localStorage.setItem("theme", "dark");
	savePrivacyChoices(NO_ANALYTICS);

	return { queryClient, store };
}

function expectAccountStateCleared(
	queryClient: QueryClient,
	store: ReturnType<typeof createStore>,
) {
	expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
	expect(store.get(SelectedWorkspaceIdAtom)).toBeNull();
	expect(store.get(appViewSelectorAtom)).toBe("kanban");
	expect(store.get(boardViewModeAtom)).toBe("board");
	expect(store.get(multiselectModeAtom)).toBe(false);
	expect(store.get(selectedItemIdsAtom).size).toBe(0);
	expect(store.get(WorkspaceAccessAtom)).toHaveLength(0);
	for (const key of [
		"selected-workspace-id",
		"isKanbanTableView",
		"boardViewMode",
		LAST_SETTINGS_TAB_KEY,
	]) {
		expect(localStorage.getItem(key)).toBeNull();
	}
	expect(localStorage.getItem("theme")).toBe("dark");
	expect(localStorage.getItem(PRIVACY_CHOICES_KEY)).not.toBeNull();
}

function renderCleanup(
	queryClient: QueryClient,
	store: ReturnType<typeof createStore>,
) {
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(
			QueryClientProvider,
			{ client: queryClient },
			createElement(JotaiProvider, { store }, children),
		);
	return renderHook(() => useClearSignedInStateOnSignOut(), { wrapper });
}

describe("clearSignedInState", () => {
	afterEach(() => localStorage.clear());

	it("drops the account's cache, atoms and keys, and keeps device choices", () => {
		const { queryClient, store } = signedInState();
		clearSignedInState(queryClient, store);
		expectAccountStateCleared(queryClient, store);
	});

	it("forgets the board search, also for the same workspace", () => {
		const { queryClient, store } = signedInState();
		store.set(searchQueryAtom, "secret");
		clearSignedInState(queryClient, store);

		store.set(SelectedWorkspaceIdAtom, "ws-a");
		expect(store.get(searchQueryAtom)).toBe("");
	});

	it("keeps the session, so the page does not go back to loading it", () => {
		const { queryClient, store } = signedInState();
		const signedOut = { signedIn: false, userId: null };
		queryClient.setQueryData(["session"], signedOut);

		clearSignedInState(queryClient, store);

		expect(queryClient.getQueryData(["session"])).toBe(signedOut);
		expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
	});
});

describe("useClearSignedInStateOnSignOut", () => {
	beforeEach(() => {
		auth = { isLoaded: true, userId: "user_a" };
	});
	afterEach(() => localStorage.clear());

	it("clears when the signed-in user signs out", () => {
		const { queryClient, store } = signedInState();
		const { rerender } = renderCleanup(queryClient, store);
		expect(store.get(SelectedWorkspaceIdAtom)).toBe("ws-a");

		auth = { isLoaded: true, userId: null };
		rerender();

		expectAccountStateCleared(queryClient, store);
	});

	it("clears when a different account signs in without a reload", () => {
		const { queryClient, store } = signedInState();
		const { rerender } = renderCleanup(queryClient, store);

		auth = { isLoaded: true, userId: "user_b" };
		rerender();

		expect(store.get(SelectedWorkspaceIdAtom)).toBeNull();
		expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
	});

	it("leaves a signed-out page load alone", () => {
		// An /archive deep link stores the view before sign-in; it must survive.
		auth = { isLoaded: true, userId: null };
		const { queryClient, store } = signedInState();
		renderCleanup(queryClient, store);

		expect(store.get(appViewSelectorAtom)).toBe("archive");
		expect(queryClient.getQueryCache().getAll()).toHaveLength(2);
	});

	it("waits for the session to load before deciding", () => {
		auth = { isLoaded: false, userId: null };
		const { queryClient, store } = signedInState();
		const { rerender } = renderCleanup(queryClient, store);

		auth = { isLoaded: true, userId: "user_a" };
		rerender();

		expect(store.get(SelectedWorkspaceIdAtom)).toBe("ws-a");
	});
});
