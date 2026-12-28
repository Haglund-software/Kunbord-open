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
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import {
	archiveSelectedOpenAtom,
	multiselectModeAtom,
	setBoardSelectionAtom,
} from "@/utils/jotai/Multiselect";
import { makeBoard } from "../state/testBoards";
import { MultiselectToolbar } from "./MultiselectToolbar";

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
const t = en.item;

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

beforeEach(() => {
	vi.clearAllMocks();
	// jsdom has neither. The select uses both while it is open.
	Element.prototype.scrollTo ??= () => {};
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Infinity, retry: false } },
	});
	queryClient.setQueryData(queryKeys.categories(WORKSPACE), [
		{ id: "bug", name: "Bug" },
	]);
	const todo = makeBoard("todo", ["Apples", "Pears", "Plums", "Figs"]);
	const [apples, pears, plums, figs] = todo.items;
	apples.priority = Priorities.High;
	apples.assigneeUserId = "ada";
	pears.priority = Priorities.High;
	plums.priority = Priorities.Low;
	figs.assigneeIsFormer = true;
	queryClient.setQueryData(queryKeys.boards(WORKSPACE), [todo]);

	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	store.set(multiselectModeAtom, true);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);

	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<MultiselectToolbar />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
});

afterEach(() => {
	cleanup();
	stop();
	queryClient.clear();
	localStorage.clear();
	vi.unstubAllGlobals();
});

const select = (...itemIds: Array<string>) =>
	act(() => store.set(setBoardSelectionAtom, "todo", itemIds, true));

const trigger = (name: string) =>
	screen.getByRole<HTMLButtonElement>("combobox", { name });

const isOpen = (name: string) =>
	trigger(name).getAttribute("aria-expanded") === "true";

async function openList(name: string) {
	fireEvent.click(trigger(name));
	await waitFor(() => expect(isOpen(name)).toBe(true));
	return within(screen.getByRole("listbox"));
}

async function pick(name: string, option: string | RegExp) {
	const list = await openList(name);
	fireEvent.click(list.getByRole("option", { name: option }));
	await waitFor(() => expect(isOpen(name)).toBe(false));
}

const tickedOptions = (list: Awaited<ReturnType<typeof openList>>) =>
	list
		.getAllByRole("option")
		.filter((option) => option.getAttribute("aria-selected") === "true");

describe("MultiselectToolbar", () => {
	it("is disabled until items are selected", () => {
		expect(trigger(t.priority.heading).disabled).toBe(true);
		select("todo-0");
		expect(trigger(t.priority.heading).disabled).toBe(false);
	});

	it("sets the category, priority and assignee of the selected items", async () => {
		select("todo-0", "todo-2");
		const ids = new Set(["todo-0", "todo-2"]);

		await pick(t.category.heading, "Bug");
		expect(actions.bulkChangeCategory).toHaveBeenCalledExactlyOnceWith(
			ids,
			"bug",
		);
		await pick(t.priority.heading, t.priorities.highest);
		expect(actions.bulkChangePriority).toHaveBeenCalledExactlyOnceWith(
			ids,
			Priorities.Highest,
		);
		await pick(t.assignee.heading, /Ada/);
		expect(actions.bulkChangeAssignee).toHaveBeenCalledExactlyOnceWith(
			ids,
			"ada",
		);
	});

	it("shows the value the items share, and the property's name when they differ", async () => {
		select("todo-0", "todo-1");
		expect(trigger(t.priority.heading).textContent).toBe(t.priorities.high);

		select("todo-2");
		expect(trigger(t.priority.heading).textContent).toBe(t.priority.heading);
		expect(tickedOptions(await openList(t.priority.heading))).toHaveLength(0);
	});

	it("unassigns when only some are assigned, or to someone who left", async () => {
		select("todo-0", "todo-1");
		await pick(t.assignee.heading, t.assignee.unassigned);
		expect(actions.bulkChangeAssignee).toHaveBeenCalledTimes(1);

		act(() =>
			store.set(setBoardSelectionAtom, "todo", ["todo-0", "todo-1"], false),
		);
		select("todo-3");
		await pick(t.assignee.heading, t.assignee.unassigned);
		expect(actions.bulkChangeAssignee).toHaveBeenLastCalledWith(
			new Set(["todo-3"]),
			null,
		);
	});

	it("saves nothing when the selection changes or keys are pressed on a closed select", async () => {
		select("todo-0");
		select("todo-2");
		const priority = trigger(t.priority.heading);
		act(() => priority.focus());
		for (const key of ["ArrowRight", "ArrowLeft", "Home", "End", "l"]) {
			fireEvent.keyDown(priority, { key });
		}
		await act(async () => {});
		expect(actions.bulkChangePriority).not.toHaveBeenCalled();

		fireEvent.keyDown(priority, { key: "ArrowDown" });
		await waitFor(() => expect(isOpen(t.priority.heading)).toBe(true));
	});

	it("asks before archiving", () => {
		select("todo-0");
		fireEvent.click(
			screen.getByRole("button", { name: t.multiselect.archive }),
		);
		expect(store.get(archiveSelectedOpenAtom)).toBe(true);
	});
});
