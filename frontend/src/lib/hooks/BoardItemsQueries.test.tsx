// @vitest-environment jsdom

import { HubConnectionState } from "@microsoft/signalr";
import {
	focusManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getBoardItems } from "@/api/boards";
import { SignalRContext } from "@/lib/signalr/WorkspaceHubProvider";
import { BoardItemsQueries } from "./BoardItemsQueries";

vi.mock("@/api/boards", () => ({ getBoardItems: vi.fn(async () => []) }));

const WORKSPACE = "ws-1";
let queryClient: QueryClient;

beforeEach(() => {
	queryClient = new QueryClient();
	vi.mocked(getBoardItems).mockClear();
});

afterEach(() => {
	cleanup();
	focusManager.setFocused(undefined);
	queryClient.clear();
});

/** Loads one board's items, then leaves the tab and comes back at once. */
async function requestsAfterComingBack(
	status: HubConnectionState,
	liveWorkspaceId: string | null,
) {
	await act(async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<SignalRContext.Provider
					value={{
						status,
						workspaceId: liveWorkspaceId,
						reconnect: async () => {},
					}}
				>
					<BoardItemsQueries
						workspaceId={WORKSPACE}
						boardIds={["todo"]}
						enabled
					/>
				</SignalRContext.Provider>
			</QueryClientProvider>,
		);
	});
	expect(getBoardItems).toHaveBeenCalledTimes(1);
	await act(async () => {
		focusManager.setFocused(false);
		focusManager.setFocused(true);
	});
	return vi.mocked(getBoardItems).mock.calls.length - 1;
}

const { Connected, Disconnected } = HubConnectionState;

it.each([
	["private workspace", Disconnected, null, 1],
	["private workspace, connected for another one", Connected, "ws-2", 1],
	["shared workspace that lost its connection", Disconnected, WORKSPACE, 1],
	["shared workspace that is live", Connected, WORKSPACE, 0],
])("%s: coming back to the tab", async (_, status, liveId, requests) => {
	expect(await requestsAfterComingBack(status, liveId)).toBe(requests);
});
