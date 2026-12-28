// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient } from "@tanstack/react-query";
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/english";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import {
	archiveSelectedOpenAtom,
	multiselectHostReadyAtom,
	multiselectModeAtom,
	setBoardSelectionAtom,
} from "@/utils/jotai/Multiselect";
import { makeBoard } from "../state/testBoards";
import { ArchiveSelectedDialog } from "./ArchiveSelectedDialog";

const actions = vi.hoisted(() => ({ archiveItems: vi.fn(async () => {}) }));

vi.mock("@/lib/hooks/useBoardActions", () => ({
	useBoardActions: () => actions,
}));
vi.mock("@/utils/hooks/useWorkspaceItemAccess", () => ({
	useWorkspaceItemAccess: () => ({ canEditItems: true, canDeleteItems: true }),
}));

const WORKSPACE = "ws-1";
const t = en.item.multiselect;
const selected = new Set(["todo-0", "todo-1"]);

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

beforeEach(() => {
	vi.clearAllMocks();
	queryClient = new QueryClient();
	queryClient.setQueryData(queryKeys.boards(WORKSPACE), [
		makeBoard("todo", ["Apples", "Pears", "Plums"]),
	]);

	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	store.set(multiselectModeAtom, true);
	store.set(setBoardSelectionAtom, "todo", [...selected], true);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	cleanup();
	stop();
	queryClient.clear();
	localStorage.clear();
});

async function openDialog() {
	const view = render(
		<ChakraProvider value={defaultSystem}>
			<JotaiProvider store={store}>
				<ArchiveSelectedDialog />
			</JotaiProvider>
		</ChakraProvider>,
	);
	act(() => store.set(archiveSelectedOpenAtom, true));
	return { view, dialog: within(await screen.findByRole("dialog")) };
}

describe("ArchiveSelectedDialog", () => {
	it("archives the selected items once confirmed", async () => {
		const { dialog } = await openDialog();
		expect(dialog.getByText(t.archiveBody(2))).toBeTruthy();
		fireEvent.click(dialog.getByRole("button", { name: t.archiveConfirm(2) }));
		expect(actions.archiveItems).toHaveBeenCalledWith(selected);
		await waitFor(() => expect(store.get(archiveSelectedOpenAtom)).toBe(false));
	});

	it("stays closed without a selection, and ends with multiselect", async () => {
		const { view } = await openDialog();
		act(() => store.set(setBoardSelectionAtom, "todo", [...selected], false));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		act(() => store.set(multiselectModeAtom, false));
		expect(store.get(archiveSelectedOpenAtom)).toBe(false);

		expect(store.get(multiselectHostReadyAtom)).toBe(true);
		view.unmount();
		expect(store.get(multiselectHostReadyAtom)).toBe(false);
	});
});
