// @vitest-environment jsdom

import {
	QueryClient,
	QueryClientProvider,
	QueryObserver,
	useQuery,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBoardItems, getBoardNames } from "@/api/boards";
import { moveItems as sendMove } from "@/api/items";
import { makeBoard, toHeaders } from "@/components/board/state/testBoards";
import { BoardItemsQueries } from "@/lib/hooks/BoardItemsQueries";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import type { ItemMove } from "@/lib/utils/boardItems";
import { insertItemAtHead, moveItems } from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { boardNamesQuery, queryKeys, readBoards } from "@/queries";
import {
	applyWorkspaceHubEvent,
	resyncWorkspaceQueries,
} from "./workspaceHubEvents";

vi.mock("@/api/boards", () => ({
	getBoardNames: vi.fn(),
	getBoardItems: vi.fn(),
	getBoardSummaries: vi.fn(async () => []),
}));
vi.mock("@/api/items", () => ({ moveItems: vi.fn() }));
vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

const WORKSPACE = "ws-1";
const FIRST: ItemMove = {
	itemIds: new Set(["open-0"]),
	boardId: "done",
	afterItemId: null,
};
const SECOND: ItemMove = {
	itemIds: new Set(["open-1"]),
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
	readBoards(queryClient, WORKSPACE)
		?.find((board) => board.id === boardId)
		?.items.map((item) => item.id);

/** Lets the requests and refetches that are ready finish. */
const settle = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

/** The items on these boards changed. */
const hearChange = (...boardIds: Array<string>) =>
	applyWorkspaceHubEvent(queryClient, store, "BoardChanges", [
		WORKSPACE,
		boardIds,
	]);

/** The boards whose items were fetched since the board was opened, in order. */
const fetchedBoards = () =>
	vi.mocked(getBoardItems).mock.calls.map(([, boardId]) => boardId);

/** What a change can touch besides the boards. */
const RELATED = ["boardSummaries", "categories", "archivedItems"] as const;

const cacheRelatedData = () => {
	for (const name of RELATED) {
		queryClient.setQueryData(queryKeys[name](WORKSPACE), []);
	}
};

const outdated = () =>
	RELATED.filter(
		(name) =>
			queryClient.getQueryState(queryKeys[name](WORKSPACE))?.isInvalidated,
	);

const itemsOnServer = (boardId: string) =>
	serverBoards.find((board) => board.id === boardId)?.items ?? [];

const saveOnServer = (move: ItemMove) => {
	serverBoards = moveItems(serverBoards, move);
};

const addTeammatesItem = () => {
	const [item] = makeBoard("teammate", ["New"]).items;
	serverBoards = insertItemAtHead(serverBoards, "open", item);
};

/** Fetches what the open board does. */
function OpenBoard() {
	const { data } = useQuery(boardNamesQuery(WORKSPACE, true));
	return createElement(BoardItemsQueries, {
		workspaceId: WORKSPACE,
		boardIds: data?.map((board) => board.id),
		enabled: true,
	});
}

/** The open board, and the actions its user has. */
async function renderBoards() {
	vi.mocked(getBoardItems).mockClear();
	const { result, unmount } = renderHook(useBoardActions, {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(
				QueryClientProvider,
				{ client: queryClient },
				createElement(
					JotaiProvider,
					{ store },
					createElement(OpenBoard),
					children,
				),
			),
	});
	// The boards load first, and only then are their items asked for.
	await vi.waitFor(async () => {
		await settle();
		expect(getBoardItems).toHaveBeenCalled();
	});
	await settle();
	vi.mocked(getBoardNames).mockClear();
	vi.mocked(getBoardItems).mockClear();

	const move = async (itemMove: ItemMove) => {
		act(() => void result.current.moveItems(itemMove));
		await settle();
	};
	return { move, unmount };
}

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	serverBoards = [makeBoard("open", ["One", "Two"]), makeBoard("done", [])];
	requests = [];
	vi.mocked(getBoardNames).mockImplementation(async () =>
		toHeaders(serverBoards),
	);
	vi.mocked(getBoardItems).mockImplementation(async (_, boardId) =>
		itemsOnServer(boardId),
	);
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
	it("refetches that board at once, and no other, when nothing is being saved", async () => {
		await renderBoards();
		addTeammatesItem();
		hearChange("open");
		await settle();

		expect(fetchedBoards()).toEqual(["open"]);
		expect(getBoardNames).not.toHaveBeenCalled();
		expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
	});

	it("doesn't undo a move that is still being saved", async () => {
		const { move } = await renderBoards();
		await move(FIRST);
		await move(SECOND);

		// The first move is saved, and its event is heard before the second is.
		saveOnServer(FIRST);
		hearChange("open", "done");
		requests[0].succeed();
		await settle();

		expect(getBoardItems).not.toHaveBeenCalled();
		expect(itemIds("done")).toEqual(["open-0", "open-1"]);

		saveOnServer(SECOND);
		requests[1].succeed();
		await settle();

		expect(fetchedBoards()).toEqual(["open", "done"]);
		expect(itemIds("done")).toEqual(["open-0", "open-1"]);
	});

	it("shows a teammate's change once the move is saved", async () => {
		const { move } = await renderBoards();
		await move(FIRST);
		addTeammatesItem();
		hearChange("open");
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
		hearChange("open");

		requests[0].fail();
		await settle();

		expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
		expect(itemIds("done")).toEqual([]);
	});

	it("shows a teammate's change when the board closed during the move", async () => {
		const { move, unmount } = await renderBoards();
		await move(FIRST);
		addTeammatesItem();
		hearChange("open");
		unmount();

		saveOnServer(FIRST);
		requests[0].succeed();
		await settle();
		await renderBoards();

		expect(itemIds("open")).toEqual(["teammate-0", "open-1"]);
	});

	it("refreshes the item counts at once, also while a move is being saved", async () => {
		const { move } = await renderBoards();
		cacheRelatedData();
		await move(FIRST);
		hearChange("open");

		// The archive changes only with a WorkspaceChange.
		expect(outdated()).toEqual(["boardSummaries", "categories"]);
		applyWorkspaceHubEvent(queryClient, store, "WorkspaceChange", [WORKSPACE]);
		expect(outdated()).toEqual([
			"boardSummaries",
			"categories",
			"archivedItems",
		]);
	});

	it("only waits for writes to its own workspace", async () => {
		const { move } = await renderBoards();
		const getOthers = vi.fn(async (): Promise<Array<Item>> => []);
		const others = new QueryObserver(queryClient, {
			queryKey: queryKeys.boardItems("ws-2", "other"),
			queryFn: getOthers,
		});
		const stop = others.subscribe(() => {});
		await move(FIRST);
		getOthers.mockClear();
		applyWorkspaceHubEvent(queryClient, store, "BoardChanges", [
			"ws-2",
			["other"],
		]);

		expect(getOthers).toHaveBeenCalledTimes(1);
		stop();
	});

	it("shows a change to a board that isn't part of the pending move", async () => {
		serverBoards.push(makeBoard("later", []));
		const { move } = await renderBoards();
		await move(FIRST);
		const [item] = makeBoard("teammate", ["New"]).items;
		serverBoards = insertItemAtHead(serverBoards, "later", item);
		hearChange("later");
		await settle();
		expect(itemIds("later")).toEqual([]);

		saveOnServer(FIRST);
		requests[0].succeed();
		await settle();

		expect(itemIds("later")).toEqual(["teammate-0"]);
	});

	it("doesn't settle for a first fetch that was answered before the change", async () => {
		const before = itemsOnServer("open");
		let answer: () => void = () => {};
		vi.mocked(getBoardItems).mockImplementationOnce(
			() => new Promise((resolve) => (answer = () => resolve(before))) as never,
		);
		await renderBoards();
		expect(itemIds("open")).toEqual([]);

		addTeammatesItem();
		hearChange("open");
		answer();
		await settle();

		expect(fetchedBoards()).toEqual(["open"]);
		expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
	});

	it("refetches the boards but none of their items for a change to the workspace", async () => {
		await renderBoards();
		serverBoards = serverBoards.map((board) => ({ ...board, name: "Renamed" }));
		applyWorkspaceHubEvent(queryClient, store, "WorkspaceChange", [WORKSPACE]);
		await settle();

		expect(getBoardItems).not.toHaveBeenCalled();
		expect(readBoards(queryClient, WORKSPACE)?.[0]).toMatchObject({
			name: "Renamed",
			items: [{ id: "open-0" }, { id: "open-1" }],
		});
	});
});

describe("the user's own move", () => {
	it("refetches only the board it was made on", async () => {
		const { move } = await renderBoards();
		await move({
			itemIds: new Set(["open-0"]),
			boardId: "open",
			afterItemId: "open-1",
		});
		requests[0].succeed();
		await settle();

		expect(fetchedBoards()).toEqual(["open"]);
		expect(getBoardNames).not.toHaveBeenCalled();
	});

	it("shows up on a board that was still loading", async () => {
		vi.mocked(getBoardItems).mockImplementation(async (_, boardId) =>
			boardId === "done" ? new Promise(() => {}) : itemsOnServer(boardId),
		);
		const { move } = await renderBoards();
		await move(FIRST);
		expect(itemIds("open")).toEqual(["open-1"]);

		vi.mocked(getBoardItems).mockImplementation(async (_, boardId) =>
			itemsOnServer(boardId),
		);
		saveOnServer(FIRST);
		requests[0].succeed();
		await settle();

		expect(itemIds("done")).toEqual(["open-0"]);
	});
});

it("asks for every board's items at once, in board order", async () => {
	serverBoards = ["backlog", "doing", "review"].map((id) => makeBoard(id, []));
	const asked: Array<string> = [];
	vi.mocked(getBoardItems).mockImplementation((_, boardId) => {
		asked.push(boardId);
		return new Promise(() => {}) as never;
	});
	await renderBoards();

	expect(asked).toEqual(["backlog", "doing", "review"]);
});

it("a resync after a reconnect refetches every board", async () => {
	await renderBoards();
	addTeammatesItem();
	resyncWorkspaceQueries(queryClient, WORKSPACE);
	await settle();

	expect(getBoardNames).toHaveBeenCalledTimes(1);
	expect(fetchedBoards()).toEqual(["open", "done"]);
	expect(itemIds("open")).toEqual(["teammate-0", "open-0", "open-1"]);
});

it("a resync after a reconnect doesn't undo a move that is still being saved", async () => {
	const { move } = await renderBoards();
	await move(FIRST);
	resyncWorkspaceQueries(queryClient, WORKSPACE);
	await settle();

	expect(getBoardItems).not.toHaveBeenCalled();
	expect(itemIds("done")).toEqual(["open-0"]);
});
