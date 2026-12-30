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
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { en } from "@/i18n/english";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import {
	multiselectModeAtom,
	selectedItemIdsAtom,
	setItemsSelectedAtom,
} from "@/utils/jotai/Multiselect";
import { BoardSettingsProvider } from "./BoardSettings";
import { BoardToolbar } from "./BoardToolbar";
import { KanbanBoard } from "./KanbanBoard";
import { cacheBoards, makeBoard } from "./state/testBoards";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({
		isLoaded: true,
		isSignedIn: true,
		userId: "user-1",
	}),
}));
vi.mock("@/utils/hooks/useWorkspaceItemAccess", () => ({
	useWorkspaceItemAccess: () => ({ canEditItems: true }),
}));
vi.mock("@/utils/hooks/useSharedWorkspaceCollaborators", () => ({
	useSharedWorkspaceCollaborators: () => ({
		isShared: false,
		collaborators: [],
		isPending: false,
	}),
}));
vi.mock("@/lib/hooks/useBoardActions", () => ({
	useBoardActions: () => ({ moveItems: vi.fn() }),
}));
// The card menu has its own tests and queries; a card only needs its slot.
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
	// Nor CSS.escape, which a dragged card is looked up with. Test ids need none.
	window.CSS ??= { escape: (id: string) => id } as typeof CSS;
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
		makeBoard("todo", ["Apples", "Pears"]),
		makeBoard("done", ["Bread"]),
	]);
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

function renderBoard() {
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<BoardSettingsProvider>
						<BoardToolbar view="board" />
						<KanbanBoard />
					</BoardSettingsProvider>
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	const board = (name: string) => {
		const column = screen.getByRole("heading", { name }).closest("div");
		if (!column) throw new Error(`No column around the heading "${name}"`);
		return column;
	};
	return { todo: board("todo"), done: board("done") };
}

const searchBox = () =>
	screen.getByRole<HTMLInputElement>("textbox", {
		name: t.itemSearchPlaceholder,
	});

const searchFor = (value: string) =>
	fireEvent.change(searchBox(), { target: { value } });

const cards = (board: HTMLElement) =>
	[...board.querySelectorAll("li")].map((card) => card.textContent);

/** The dragged card, until its drop has ended. */
const inTheAir = () =>
	[...document.querySelectorAll("li")].filter(
		(li) => li.style.position === "fixed",
	);

function pickUp(card: HTMLElement) {
	fireEvent.mouseDown(card, { button: 0, clientX: 10, clientY: 10 });
	fireEvent.mouseMove(window, { clientX: 20, clientY: 20 });
}

describe("KanbanBoard", () => {
	it("shows every board with its cards", () => {
		const { todo, done } = renderBoard();
		expect(cards(todo)).toEqual(["Apples", "Pears"]);
		expect(cards(done)).toEqual(["Bread"]);
	});

	it("shows what the user chose for this workspace", () => {
		const nav = en.common.nav;
		cacheBoards(queryClient, WORKSPACE, [
			makeBoard("todo", ["Apples", "Pears"], { description: "Groceries" }),
			makeBoard("done", ["Bread"]),
		]);
		const { todo } = renderBoard();
		const tableSwitch = () =>
			screen.queryByRole("group", { name: nav.boardLayoutSwitcherAria });
		expect(within(todo).getByTitle(t.itemCountBadgeTitle).textContent).toBe(
			"2",
		);
		expect(within(todo).getByText("Groceries")).toBeTruthy();
		expect(tableSwitch()).toBeNull();

		cleanup();
		queryClient.setQueryData(queryKeys.userWorkspaceSettings(WORKSPACE), {
			showItemCount: false,
			showBoardDescriptions: false,
			stripedBoards: false,
			showBoardTableSwitch: true,
		});
		const changed = renderBoard();
		expect(within(changed.todo).queryByTitle(t.itemCountBadgeTitle)).toBeNull();
		expect(within(changed.todo).queryByText("Groceries")).toBeNull();
		expect(tableSwitch()).toBeTruthy();
	});

	it("filters every board by one search until it is cleared", () => {
		const { todo, done } = renderBoard();
		searchFor("ea");
		expect(cards(todo)).toEqual(["Pears"]);
		expect(cards(done)).toEqual(["Bread"]);

		searchFor("apples");
		expect(cards(todo)).toEqual(["Apples"]);
		expect(cards(done)).toEqual([]);

		fireEvent.click(screen.getByRole("button", { name: t.clearItemSearch }));
		expect(cards(todo)).toEqual(["Apples", "Pears"]);
		expect(cards(done)).toEqual(["Bread"]);
		expect(document.activeElement).toBe(searchBox());
		expect(screen.queryByRole("button", { name: t.clearItemSearch })).toBe(
			null,
		);
	});

	it("clears the search on Escape before it leaves focus mode", () => {
		const { todo } = renderBoard();
		fireEvent.click(
			within(todo).getByRole("button", { name: t.focusBoardAria }),
		);
		searchFor("apples");

		fireEvent.keyDown(searchBox(), { key: "Escape" });
		expect(searchBox().value).toBe("");
		expect(screen.queryByRole("heading", { name: "done" })).toBeNull();

		fireEvent.keyDown(searchBox(), { key: "Escape" });
		expect(screen.getByRole("heading", { name: "done" })).toBeTruthy();
	});

	it("keeps the search on an Escape that ends an input composition", () => {
		renderBoard();
		searchFor("apples");
		fireEvent.keyDown(searchBox(), { key: "Escape", isComposing: true });
		expect(searchBox().value).toBe("apples");
	});

	it("shows one board alone in focus mode, on a small screen too", () => {
		// matchMedia matches nothing here: the base (phone) breakpoint.
		const { todo } = renderBoard();
		fireEvent.click(
			within(todo).getByRole("button", { name: t.focusBoardAria }),
		);
		expect(screen.queryByRole("heading", { name: "done" })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: t.exitFocusBoardAria }));
		expect(screen.getByRole("heading", { name: "done" })).toBeTruthy();
	});

	it("selects a card by its check box, and deselects it again", async () => {
		const { todo } = renderBoard();
		act(() => store.set(multiselectModeAtom, true));

		const checkbox = within(todo).getAllByRole("checkbox")[1];
		// What a mouse clicks: the label around the hidden input.
		const label = checkbox.closest("label");
		if (!label) throw new Error("The check box has no label");

		for (const target of [checkbox, label]) {
			await act(async () => {
				fireEvent.click(target);
			});
			expect(store.get(selectedItemIdsAtom)).toEqual(new Set(["todo-1"]));
			await act(async () => {
				fireEvent.click(target);
			});
			expect(store.get(selectedItemIdsAtom)).toEqual(new Set());
		}
	});

	it("tells an empty board from one with no matches", () => {
		cacheBoards(queryClient, WORKSPACE, [
			makeBoard("todo", ["Apples"]),
			makeBoard("done", []),
		]);
		const { todo, done } = renderBoard();
		expect(within(done).getByText(t.emptyHeading)).toBeTruthy();
		expect(within(todo).queryByText(t.searchNoMatchesHeading)).toBeNull();

		searchFor("zzz");
		expect(within(todo).getByText(t.searchNoMatchesHeading)).toBeTruthy();
		expect(within(done).queryByText(t.searchNoMatchesHeading)).toBeNull();
	});

	it("shows the boards that are here while another still loads", () => {
		queryClient.removeQueries({ queryKey: doneItems });
		const { todo, done } = renderBoard();

		expect(cards(todo)).toEqual(["Apples", "Pears"]);
		expect(within(done).getByText(t.loadingItems)).toBeTruthy();
		// Neither empty nor counted: nobody knows yet.
		const countVisibility = () =>
			getComputedStyle(within(done).getByTitle(t.itemCountBadgeTitle))
				.visibility;
		expect(within(done).queryByText(t.emptyHeading)).toBeNull();
		expect(countVisibility()).toBe("hidden");

		act(() => {
			queryClient.setQueryData(doneItems, makeBoard("done", ["Bread"]).items);
		});
		expect(cards(done)).toEqual(["Bread"]);
		expect(countVisibility()).toBe("visible");
		expect(within(done).queryByText(t.loadingItems)).toBeNull();
	});

	it("loads one board again when its items failed to load", async () => {
		queryClient.removeQueries({ queryKey: doneItems });
		const getItems = vi
			.fn(async () => makeBoard("done", ["Bread"]).items)
			.mockRejectedValueOnce(new Error("offline"));
		await queryClient.prefetchQuery({ queryKey: doneItems, queryFn: getItems });

		const { todo, done } = renderBoard();
		expect(cards(todo)).toEqual(["Apples", "Pears"]);
		expect(within(todo).queryByText(t.loadFailedHeading)).toBeNull();
		expect(within(done).getByText(t.loadFailedHeading)).toBeTruthy();

		await act(async () => {
			fireEvent.click(
				within(done).getByRole("button", { name: en.common.error.retry }),
			);
		});
		expect(cards(done)).toEqual(["Bread"]);
		expect(getItems).toHaveBeenCalledTimes(2);
	});

	it("selects a card on click, and a board's cards with select all", () => {
		const { todo } = renderBoard();
		act(() => store.set(multiselectModeAtom, true));

		fireEvent.click(todo.querySelectorAll("li")[1]);
		expect(store.get(selectedItemIdsAtom)).toEqual(new Set(["todo-1"]));

		fireEvent.click(
			within(todo).getByRole("button", { name: en.item.multiselect.selectAll }),
		);
		expect(store.get(selectedItemIdsAtom)).toEqual(
			new Set(["todo-0", "todo-1"]),
		);
	});

	it("shows on a dragged card how many go with it", async () => {
		const { todo } = renderBoard();
		act(() => {
			store.set(multiselectModeAtom, true);
			store.set(setItemsSelectedAtom, ["todo-0", "todo-1", "done-0"], true);
		});
		searchFor("apples");

		pickUp(todo.querySelectorAll("li")[0]);
		await waitFor(() => expect(inTheAir()[0]?.textContent).toBe("Apples3"));

		fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
		await waitFor(() => expect(inTheAir()).toHaveLength(0));
		expect(cards(todo)).toEqual(["Apples"]);
	});

	// jsdom runs no transitions, like a page where something turned them off.
	it("puts a dropped card back in the list without a transition to end it", async () => {
		const { todo } = renderBoard();

		pickUp(todo.querySelectorAll("li")[0]);
		fireEvent.mouseMove(window, { clientX: 30, clientY: 30 });
		await waitFor(() => expect(inTheAir()).toHaveLength(1));
		// The library moves the card in an animation frame.
		await waitFor(() =>
			expect(inTheAir()[0].style.transform).toContain("translate"),
		);
		fireEvent.mouseUp(window, { clientX: 30, clientY: 30 });
		expect(inTheAir()).toHaveLength(1);

		await waitFor(() => expect(inTheAir()).toHaveLength(0));
		expect(cards(todo)).toEqual(["Apples", "Pears"]);
	});
});
