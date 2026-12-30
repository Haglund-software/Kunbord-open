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
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { updateItem } from "@/api/items";
import { cacheBoards, makeBoard } from "@/components/board/state/testBoards";
import { en } from "@/i18n/english";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { ItemMenu, ItemMenuOverlayViewport } from "./ItemMenu";

vi.mock("@/api/items", () => ({ updateItem: vi.fn(async () => ({})) }));
vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
vi.mock("@/utils/hooks/useWorkspaceItemAccess", () => ({
	useWorkspaceItemAccess: () => ({ canEditItems: true, canDeleteItems: true }),
}));
vi.mock("@/utils/hooks/useSharedWorkspaceCollaborators", () => ({
	useSharedWorkspaceCollaborators: () => ({
		isShared: true,
		collaborators: [],
		isPending: false,
	}),
}));
// Its links need a router, and none of it is under test here.
vi.mock("@/components/item/ItemPropertyRows", () => ({
	ItemPropertyRows: () => null,
}));

const WORKSPACE = "ws-1";
const t = en.item.edit;
const itemsKey = (boardId: string) => queryKeys.boardItems(WORKSPACE, boardId);
const [apples] = makeBoard("todo", ["Apples"]).items;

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
	vi.mocked(updateItem).mockClear();
	queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Infinity, retry: false } },
	});
	queryClient.setQueryData(queryKeys.categories(WORKSPACE), []);
	cacheBoards(queryClient, WORKSPACE, [
		makeBoard("todo", ["Apples"]),
		makeBoard("done", []),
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

/** Opens the dialog from a card that then goes away, and changes the name. */
async function openAndRename(name: string) {
	const page = (card: React.ReactNode) => (
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					{card}
					<ItemMenuOverlayViewport />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>
	);
	const { rerender } = render(page(<ItemMenu item={apples} />));
	await act(async () => {
		fireEvent.click(screen.getByRole("button"));
	});
	rerender(page(null));
	fireEvent.change(await screen.findByDisplayValue("Apples"), {
		target: { value: name },
	});
}

const setItems = (boardId: string, items: Array<Item>) =>
	act(async () => {
		queryClient.setQueryData(itemsKey(boardId), items);
	});
const saveButton = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: t.saveBtn });

it("saves an item that someone moved to another board meanwhile", async () => {
	await openAndRename("Pears");
	await setItems("todo", []);
	await setItems("done", [{ ...apples, boardId: "done" }]);

	expect(screen.queryByText(t.gone.title)).toBeNull();
	await act(async () => {
		fireEvent.click(saveButton());
	});
	expect(updateItem).toHaveBeenCalledWith(
		expect.objectContaining({ id: apples.id, name: "Pears" }),
	);
});

it("says so when the item is gone, and keeps what was typed", async () => {
	await openAndRename("Pears");
	await setItems("todo", []);

	expect(screen.getByText(t.gone.title)).toBeTruthy();
	expect(screen.getByDisplayValue("Pears")).toBeTruthy();
	expect(saveButton().disabled).toBe(true);
});

it("doesn't call a moved item gone while its new board is fetched", async () => {
	let answer: (items: Array<Item>) => void = () => {};
	await openAndRename("Pears");
	await act(async () => {
		void queryClient.prefetchQuery({
			queryKey: itemsKey("done"),
			queryFn: () =>
				new Promise<Array<Item>>((resolve) => {
					answer = resolve;
				}),
			staleTime: 0,
		});
	});
	await setItems("todo", []);
	expect(screen.queryByText(t.gone.title)).toBeNull();
	expect(saveButton().disabled).toBe(false);

	await act(async () => answer([{ ...apples, boardId: "done" }]));
	await waitFor(() => expect(queryClient.isFetching()).toBe(0));
	expect(screen.queryByText(t.gone.title)).toBeNull();
});
