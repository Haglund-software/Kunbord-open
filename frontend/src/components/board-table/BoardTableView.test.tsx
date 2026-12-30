// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { BoardSettingsProvider } from "@/components/board/BoardSettings";
import {
	cacheBoards,
	makeBoard,
	toHeaders,
} from "@/components/board/state/testBoards";
import { en } from "@/i18n/english";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { BoardTableView } from "./BoardTableView";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
vi.mock("@/utils/hooks/useWorkspaceItemAccess", () => ({
	useWorkspaceItemAccess: () => ({ canEditItems: true, canDeleteItems: true }),
}));
vi.mock("@/utils/hooks/useSharedWorkspaceCollaborators", () => ({
	useSharedWorkspaceCollaborators: () => ({
		isShared: false,
		collaborators: [],
		isPending: false,
	}),
}));
vi.mock("@/lib/hooks/useBoardActions", () => ({
	useBoardActions: () => ({ archiveItems: vi.fn() }),
}));
vi.mock("@/components/item/ItemMenu", () => ({ ItemMenu: () => null }));

const WORKSPACE = "ws-1";
const t = en.itemContainer;
const doneItems = queryKeys.boardItems(WORKSPACE, "done");

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

beforeAll(() => {
	// jsdom has no matchMedia; Chakra's breakpoints read it.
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
	queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Infinity, retry: false } },
	});
	queryClient.setQueryData(queryKeys.workspaceSettings(WORKSPACE), {
		preferences: {},
	});
	queryClient.setQueryData(
		queryKeys.userWorkspaceSettings(WORKSPACE),
		DEFAULT_USER_WORKSPACE_SETTINGS,
	);
	queryClient.setQueryData(queryKeys.categories(WORKSPACE), []);
	cacheBoards(queryClient, WORKSPACE, [
		makeBoard("todo", ["Apples"]),
		makeBoard("done", ["Bread"]),
	]);
	queryClient.removeQueries({ queryKey: doneItems });
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	cleanup();
	stop();
	queryClient.clear();
	localStorage.clear();
});

const renderTable = () =>
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<BoardSettingsProvider>
						<BoardTableView />
					</BoardSettingsProvider>
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);

describe("BoardTableView", () => {
	it("waits for every board's items", () => {
		renderTable();
		expect(screen.getByText(t.loadingItems)).toBeTruthy();
		expect(screen.queryByText("Apples")).toBeNull();

		act(() => {
			queryClient.setQueryData(doneItems, makeBoard("done", ["Bread"]).items);
		});
		expect(screen.queryByText(t.loadingItems)).toBeNull();
		expect(screen.getAllByText("Apples").length).toBeGreaterThan(0);
		expect(screen.getAllByText("Bread").length).toBeGreaterThan(0);
	});

	it("loads the items that failed to load again, when there are no others", async () => {
		queryClient.setQueryData(queryKeys.boardItems(WORKSPACE, "todo"), []);
		const getItems = vi
			.fn(async () => makeBoard("done", ["Bread"]).items)
			.mockRejectedValueOnce(new Error("offline"));
		await queryClient.prefetchQuery({ queryKey: doneItems, queryFn: getItems });

		renderTable();
		expect(screen.getByText(t.loadFailedHeading)).toBeTruthy();
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", { name: en.common.error.retry }),
			);
		});
		expect(screen.getAllByText("Bread").length).toBeGreaterThan(0);
		expect(getItems).toHaveBeenCalledTimes(2);
	});

	it("keeps the rows while a board that was just added loads", () => {
		queryClient.setQueryData(doneItems, makeBoard("done", ["Bread"]).items);
		renderTable();
		act(() => {
			queryClient.setQueryData(
				queryKeys.boardNames(WORKSPACE),
				toHeaders(["todo", "done", "new"].map((id) => makeBoard(id, []))),
			);
		});
		expect(screen.getAllByText("Apples").length).toBeGreaterThan(0);
		expect(screen.queryByText(t.loadingItems)).toBeNull();
	});

	it("names the board that failed, above the other boards' rows", async () => {
		let answer: (items: Array<Item>) => void = () => {};
		const getItems = vi
			.fn(() => new Promise<Array<Item>>((resolve) => (answer = resolve)))
			.mockRejectedValueOnce(new Error("offline"));
		await queryClient.prefetchQuery({ queryKey: doneItems, queryFn: getItems });

		renderTable();
		const notice = () => screen.queryByText(en.boardTable.loadFailed("done"));
		expect(notice()).toBeTruthy();
		expect(screen.getAllByText("Apples").length).toBeGreaterThan(0);
		expect(screen.queryByText(t.loadFailedHeading)).toBeNull();

		// It stays, with a busy button, until the items are here.
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", { name: en.common.error.retry }),
			);
		});
		expect(notice()).toBeTruthy();
		expect(screen.getAllByText("Apples").length).toBeGreaterThan(0);

		await act(async () => answer(makeBoard("done", ["Bread"]).items));
		expect(notice()).toBeNull();
		expect(screen.getAllByText("Bread").length).toBeGreaterThan(0);
	});
});
