// @vitest-environment jsdom

import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBoards } from "@/api/boards";
import { moveItem as sendMove } from "@/api/items";
import { makeBoard } from "@/components/board/state/testBoards";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import type { Board } from "@/lib/types/board";
import type { ItemMove } from "@/lib/utils/boardItems";
import { insertItemAtHead, moveItem } from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { boardsQuery, queryKeys } from "@/queries";
import {
	applyWorkspaceHubEvent,
	resyncWorkspaceQueries,
} from "./workspaceHubEvents";

vi.mock("@/api/boards", () => ({
	getBoards: vi.fn(),
	getBoardSummaries: vi.fn(async () => []),
}));
vi.mock("@/api/items", () => ({ moveItem: vi.fn() }));
vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

const WORKSPACE = "ws-1";
const FIRST: ItemMove = {
	itemId: "open-0",
	boardId: "done",
	afterItemId: null,
};
const SECOND: ItemMove = {
	itemId: "open-1",
	boardId: "done",
	afterItemId: "open-0",
};

/** A move request the test answers itself. */
interface PendingRequest {
	succeed: () => void;
	fail: () => void;
}

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
/** What the server has, which is what a refetch returns. */
let serverBoards: Array<Board>;
let requests: Array<PendingRequest>;

const itemIds = (boardId: string) =>
	queryClient
		.getQueryData<Array<Board>>(queryKeys.boards(WORKSPACE))
		?.find((board) => board.id === boardId)
		?.items.map((item) => item.id);

/** Lets the requests and refetches that are ready finish. */
const settle = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

const hearChange = (workspaceId = WORKSPACE) =>
	applyWorkspaceHubEvent(queryClient, store, "WorkspaceChange", [workspaceId]);

const saveOnServer = (move: ItemMove) => {
	serverBoards = moveItem(serverBoards, move);
};

const addTeammatesItem = () => {
	const [item] = makeBoard("teammate", ["New"]).items;
	serverBoards = insertItemAtHead(serverBoards, "open", item);
};

/** The open board, and the actions its user has. */
async function renderBoards() {
	const { result, unmount } = renderHook(
		() => {
			useQuery(boardsQuery(WORKSPACE, true));
			return useBoardActions();
		},
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(
					QueryClientProvider,
					{ client: queryClient },
					createElement(JotaiProvider, { store }, children),
				),
		},
	);
	await settle();
	vi.mocked(getBoards).mockClear();

	const move = async (itemMove: ItemMove) => {
		act(() => void result.current.moveItem(itemMove));
		await settle();
	};
	return { move, unmount };
}

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	serverBoards = [makeBoard("open", ["One", "Two"]), makeBoard("done", [])];
	requests = [];
	vi.mocked(getBoards).mockImplementation(async () => serverBoards);
	vi.mocked(sendMove).mockImplementation(
		() =>
			new Promise((resolve, reject) => {
				requests.push({
					succeed: () => resolve(new Response() as never),
					fail: () => reject(new Error("refused")),
				});
			}) as never,
	);
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
});

afterEach(() => {
	cleanup();
	queryClient.clear();
	localStorage.clear();
	vi.restoreAllMocks();
});

describe("a board change heard over SignalR", () => {
	it("refetches the boards at once when nothing is being saved", async () => {
		await renderBoards();
		addTeammatesItem();
		hearChange();
		await settle();

		expect(getBoards).toHaveBeenCalledTimes(1);
		expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
	});

	it("doesn't undo a move that is still being saved", async () => {
		const { move } = await renderBoards();
		await move(FIRST);
		await move(SECOND);

		// The first move is saved, and its event is heard before the second is.
		saveOnServer(FIRST);
		hearChange();
		requests[0].succeed();
		await settle();

		expect(getBoards).not.toHaveBeenCalled();
		expect(itemIds("done")).toEqual(["open-0", "open-1"]);

		saveOnServer(SECOND);
		requests[1].succeed();
		await settle();

		expect(getBoards).toHaveBeenCalledTimes(1);
		expect(itemIds("done")).toEqual(["open-0", "open-1"]);
	});

	it("shows a teammate's change once the move is saved", async () => {
		const { move } = await renderBoards();
		await move(FIRST);
		addTeammatesItem();
		hearChange();
		await settle();
		expect(itemIds("open")).toEqual(["open-1"]);

		saveOnServer(FIRST);
		requests[0].succeed();
		await settle();

		expect(itemIds("open")).toEqual(["teammate-0", "open-1"]);
		expect(itemIds("done")).toEqual(["open-0"]);
	});

	it("shows a teammate's change when the move fails", async () => {
		const { move } = await renderBoards();
		await move(FIRST);
		addTeammatesItem();
		hearChange();

		requests[0].fail();
		await settle();

		expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
		expect(itemIds("done")).toEqual([]);
	});

	it("shows a teammate's change when the board closed during the move", async () => {
		const { move, unmount } = await renderBoards();
		await move(FIRST);
		addTeammatesItem();
		hearChange();
		unmount();

		saveOnServer(FIRST);
		requests[0].succeed();
		await settle();
		await renderBoards();

		expect(itemIds("open")).toEqual(["teammate-0", "open-1"]);
	});

	it("still refreshes what a pending move doesn't change", async () => {
		const { move } = await renderBoards();
		queryClient.setQueryData(queryKeys.categories(WORKSPACE), []);
		queryClient.setQueryData(queryKeys.archivedItems(WORKSPACE), []);
		await move(FIRST);
		hearChange();

		const isInvalidated = (queryKey: ReadonlyArray<unknown>) =>
			queryClient.getQueryState(queryKey)?.isInvalidated;
		expect(isInvalidated(queryKeys.categories(WORKSPACE))).toBe(true);
		expect(isInvalidated(queryKeys.archivedItems(WORKSPACE))).toBe(true);
	});

	it("only waits for writes to its own workspace", async () => {
		const { move } = await renderBoards();
		queryClient.setQueryData(queryKeys.boards("ws-2"), []);
		await move(FIRST);
		hearChange("ws-2");

		expect(
			queryClient.getQueryState(queryKeys.boards("ws-2"))?.isInvalidated,
		).toBe(true);
	});
});

it("a resync after a reconnect doesn't undo a move that is still being saved", async () => {
	const { move } = await renderBoards();
	await move(FIRST);
	resyncWorkspaceQueries(queryClient, WORKSPACE);
	await settle();

	expect(getBoards).not.toHaveBeenCalled();
	expect(itemIds("done")).toEqual(["open-0"]);
});
