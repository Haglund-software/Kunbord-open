// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/english";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { CategoryManager } from "./CategoryManager";
import { WorkspaceSettingsTab } from "./global/Workspaces/WorkspaceSettingsTab";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));

const WORKSPACE = "ws-1";
let queryClient: QueryClient;

beforeEach(() => {
	queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
		},
	});
	queryClient.setQueryData(queryKeys.userWorkspaceSettings(WORKSPACE), {
		...DEFAULT_USER_WORKSPACE_SETTINGS,
		showItemCount: false,
	});
});

afterEach(() => {
	cleanup();
	localStorage.clear();
});

function renderPage(page: ReactNode) {
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>{page}</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
}

/** Item counts can be turned off for a workspace's boards. That is only about the boards. */
describe("the settings pages, with item counts off on the boards", () => {
	it("shows how many items each category has", () => {
		queryClient.setQueryData(queryKeys.categories(WORKSPACE), [
			{ id: "bug", name: "Bug", itemCount: 7 },
		]);
		renderPage(
			<CategoryManager
				settings={{
					id: "settings-1",
					completedOnboarding: true,
					preferences: DEFAULT_WORKSPACE_PREFERENCES,
					logRetentionDays: 0,
				}}
			/>,
		);
		expect(
			screen.getByText(en.settings.categories.manager.itemCount(7)),
		).toBeTruthy();
	});

	it("shows how many items each workspace has", () => {
		queryClient.setQueryData(queryKeys.userWorkspaces, [
			{
				id: WORKSPACE,
				name: "Team",
				boardCount: 3,
				createdAt: "",
				updatedAt: "",
				numberOfMembers: 0,
				publicity: "private",
				access: "owner",
			},
		]);
		queryClient.setQueryData(queryKeys.boardSummaries(WORKSPACE), [
			{
				id: "a",
				name: "A",
				previousBoard: null,
				boardColor: null,
				itemCount: 40,
			},
			{
				id: "b",
				name: "B",
				previousBoard: "a",
				boardColor: null,
				itemCount: 2,
			},
		]);
		renderPage(<WorkspaceSettingsTab />);
		expect(screen.getByText("42")).toBeTruthy();
	});
});
