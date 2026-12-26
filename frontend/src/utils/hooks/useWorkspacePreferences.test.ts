// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateWorkspacePreferences } from "@/api";
import type {
	WorkspacePreferences,
	WorkspaceSettings,
} from "@/lib/types/workspaceSettings";
import {
	BoardColumnLayout,
	CardDensity,
	DEFAULT_WORKSPACE_PREFERENCES,
} from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries";
import { useWorkspacePreferences } from "./useWorkspacePreferences";

vi.mock("@/components/ui/common/toaster", () => ({
	toaster: { create: vi.fn() },
}));
vi.mock("@/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api")>()),
	updateWorkspacePreferences: vi.fn(),
}));

const WORKSPACE = "ws-1";
const settingsWith = (
	change: Partial<WorkspacePreferences>,
): WorkspaceSettings => ({
	id: "settings-1",
	completedOnboarding: true,
	preferences: { ...DEFAULT_WORKSPACE_PREFERENCES, ...change },
	logRetentionDays: 0,
});

/** Requests the "server" has received, to answer one at a time. */
let requests: Array<{
	resolve: (settings: WorkspaceSettings) => void;
	reject: (error: Error) => void;
}>;

/** Does `action` and lets the screen catch up: queries tell it in a timeout. */
const step = (action: () => void) =>
	act(async () => {
		action();
		await new Promise((resolve) => setTimeout(resolve, 5));
	});

function setup() {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	queryClient.setQueryData(
		queryKeys.workspaceSettings(WORKSPACE),
		settingsWith({}),
	);
	const { result } = renderHook(() => useWorkspacePreferences(WORKSPACE), {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(QueryClientProvider, { client: queryClient }, children),
	});
	return {
		queryClient,
		change: (change: Partial<WorkspacePreferences>) =>
			step(() => result.current.mutation.mutate(change)),
		shown: () => {
			const { columnLayout, cardDensity } =
				result.current.data?.preferences ?? {};
			return { columnLayout, cardDensity };
		},
	};
}

describe("useWorkspacePreferences", () => {
	beforeEach(() => {
		requests = [];
		vi.mocked(updateWorkspacePreferences).mockReset();
		vi.mocked(updateWorkspacePreferences).mockImplementation(
			() =>
				new Promise((resolve, reject) => {
					requests.push({ resolve, reject });
				}),
		);
	});

	const two = { columnLayout: BoardColumnLayout.Two };
	const compact = { cardDensity: CardDensity.Compact };

	it("keeps a newer change on screen when an earlier one is saved", async () => {
		const { change, shown } = setup();
		await change(two);
		await change(compact);
		expect(shown()).toEqual({ ...two, ...compact });
		// The second waits for the first.
		expect(requests).toHaveLength(1);

		await step(() => requests[0].resolve(settingsWith(two)));
		expect(shown()).toEqual({ ...two, ...compact });

		await waitFor(() => expect(requests).toHaveLength(2));
		await step(() => requests[1].resolve(settingsWith({ ...two, ...compact })));
		expect(shown()).toEqual({ ...two, ...compact });
	});

	it("goes back to the last saved change when a newer one fails", async () => {
		const { change, shown } = setup();
		await change(two);
		await change(compact);
		await step(() => requests[0].resolve(settingsWith(two)));
		await waitFor(() => expect(requests).toHaveLength(2));
		await step(() => requests[1].reject(new Error("offline")));

		await waitFor(() =>
			expect(shown()).toEqual({ ...two, cardDensity: CardDensity.Default }),
		);
	});

	it("shows none of the changes when they all fail", async () => {
		const { change, shown } = setup();
		await change(two);
		await change(compact);
		await step(() => requests[0].reject(new Error("server error")));
		await waitFor(() => expect(requests).toHaveLength(2));
		// The second is still being saved.
		expect(shown()).toEqual({
			columnLayout: BoardColumnLayout.Auto,
			...compact,
		});
		await step(() => requests[1].reject(new Error("server error")));

		await waitFor(() =>
			expect(shown()).toEqual({
				columnLayout: BoardColumnLayout.Auto,
				cardDensity: CardDensity.Default,
			}),
		);
	});

	it("keeps a change on screen when the settings are read again meanwhile", async () => {
		const { queryClient, change, shown } = setup();
		await change(two);
		await step(() => {
			queryClient.setQueryData(
				queryKeys.workspaceSettings(WORKSPACE),
				settingsWith(compact),
			);
		});
		expect(shown()).toEqual({ ...two, ...compact });
	});
});
