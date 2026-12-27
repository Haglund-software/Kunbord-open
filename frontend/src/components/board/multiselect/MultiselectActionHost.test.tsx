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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/english";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import { Priorities } from "@/lib/types/item";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import type { MultiselectAction } from "@/utils/jotai/Multiselect";
import {
	multiselectActionRequestAtom,
	multiselectHostReadyAtom,
	multiselectModeAtom,
	setBoardSelectionAtom,
} from "@/utils/jotai/Multiselect";
import { BoardSettingsProvider } from "../BoardSettings";
import { makeBoard } from "../state/testBoards";
import { MultiselectActionHost } from "./MultiselectActionHost";

const ada: WorkspaceAccess = {
	id: "access-1",
	userId: "ada",
	workspaceId: "ws-1",
	permission: "edit",
	username: "Ada",
};

const actions = vi.hoisted(() => ({
	bulkChangeCategory: vi.fn(),
	bulkChangePriority: vi.fn(),
	bulkChangeAssignee: vi.fn(),
	archiveItems: vi.fn(async () => {}),
}));

vi.mock("@/lib/hooks/useBoardActions", () => ({
	useBoardActions: () => actions,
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
		collaborators: [ada],
		isPending: false,
	}),
}));

const WORKSPACE = "ws-1";
const t = en.item.multiselect;
const selected = new Set(["todo-0", "todo-1"]);

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

beforeEach(() => {
	vi.clearAllMocks();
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
	queryClient.setQueryData(queryKeys.categories(WORKSPACE), [
		{ id: "bug", name: "Bug" },
	]);
	const todo = makeBoard("todo", ["Apples", "Pears", "Plums"]);
	todo.items[0].assigneeUserId = "ada";
	queryClient.setQueryData(queryKeys.boards(WORKSPACE), [todo]);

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

async function openAction(action: MultiselectAction) {
	const view = render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<BoardSettingsProvider>
						<MultiselectActionHost />
					</BoardSettingsProvider>
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	act(() => store.set(multiselectActionRequestAtom, action));
	return { view, dialog: within(await screen.findByRole("dialog")) };
}

const isClosed = () => store.get(multiselectActionRequestAtom) === null;

describe("MultiselectActionHost", () => {
	it("sets the category of the selected items", async () => {
		const { dialog } = await openAction("category");
		expect(dialog.getByText(t.setCategory)).toBeTruthy();
		expect(dialog.getByText(t.itemSelected(2))).toBeTruthy();

		fireEvent.click(dialog.getByRole("radio", { name: "Bug" }));
		expect(actions.bulkChangeCategory).toHaveBeenCalledWith(selected, "bug");
		expect(isClosed()).toBe(true);
	});

	it("sets the priority of the selected items", async () => {
		const { dialog } = await openAction("priority");
		fireEvent.click(
			dialog.getByRole("radio", { name: en.item.priorities.high }),
		);
		expect(actions.bulkChangePriority).toHaveBeenCalledWith(
			selected,
			Priorities.High,
		);
		expect(isClosed()).toBe(true);
	});

	it("assigns the selected items, or unassigns them when only some are", async () => {
		const { dialog } = await openAction("assignee");
		fireEvent.click(dialog.getByRole("option", { name: /Ada/ }));
		expect(actions.bulkChangeAssignee).toHaveBeenLastCalledWith(
			selected,
			"ada",
		);
		expect(isClosed()).toBe(true);

		act(() => store.set(multiselectActionRequestAtom, "assignee"));
		const reopened = within(await screen.findByRole("dialog"));
		fireEvent.click(
			reopened.getByRole("button", { name: en.item.assignee.unassign }),
		);
		expect(actions.bulkChangeAssignee).toHaveBeenLastCalledWith(selected, null);
	});

	it("archives the selected items once confirmed", async () => {
		const { dialog } = await openAction("archive");
		expect(dialog.getByText(t.archiveBody(2))).toBeTruthy();
		fireEvent.click(dialog.getByRole("button", { name: t.archiveConfirm(2) }));
		expect(actions.archiveItems).toHaveBeenCalledWith(selected);
		await waitFor(() => expect(isClosed()).toBe(true));
	});

	it("stays closed without a selection, and ends with multiselect", async () => {
		const { view } = await openAction("priority");
		act(() => store.set(setBoardSelectionAtom, "todo", [...selected], false));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		act(() => store.set(multiselectActionRequestAtom, "priority"));
		act(() => store.set(multiselectModeAtom, false));
		expect(isClosed()).toBe(true);

		expect(store.get(multiselectHostReadyAtom)).toBe(true);
		view.unmount();
		expect(store.get(multiselectHostReadyAtom)).toBe(false);
	});
});
