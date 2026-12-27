// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { boardViewModeAtom } from "@/utils/jotai/PrivateBoards";
import { useBoardTableViewEnabled, useBoardViewMode } from "./useBoardViewMode";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));

afterEach(() => localStorage.clear());

describe("useBoardViewMode", () => {
	it("shows the table only in workspaces where the user shows the switch", () => {
		const queryClient = new QueryClient({
			defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
		});
		for (const [workspaceId, showBoardTableSwitch] of [
			["with", true],
			["without", false],
		] as const) {
			queryClient.setQueryData(queryKeys.userWorkspaceSettings(workspaceId), {
				...DEFAULT_USER_WORKSPACE_SETTINGS,
				showBoardTableSwitch,
			});
		}
		const store = createStore();
		store.set(SelectedWorkspaceIdAtom, "with");
		store.set(boardViewModeAtom, "table");
		const { result } = renderHook(
			() => ({
				hasSwitch: useBoardTableViewEnabled(),
				view: useBoardViewMode(),
			}),
			{
				wrapper: ({ children }: { children: ReactNode }) =>
					createElement(
						QueryClientProvider,
						{ client: queryClient },
						createElement(JotaiProvider, { store }, children),
					),
			},
		);
		expect(result.current).toEqual({ hasSwitch: true, view: "table" });

		act(() => store.set(SelectedWorkspaceIdAtom, "without"));
		expect(result.current).toEqual({ hasSwitch: false, view: "board" });

		// The choice is remembered for the workspace that has the switch.
		act(() => store.set(SelectedWorkspaceIdAtom, "with"));
		expect(result.current).toEqual({ hasSwitch: true, view: "table" });
	});
});
