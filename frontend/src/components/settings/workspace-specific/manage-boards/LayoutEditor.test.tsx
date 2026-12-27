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
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { updateUserWorkspaceSettings, updateWorkspacePreferences } from "@/api";
import { en } from "@/i18n/english";
import type { BoardSummary } from "@/lib/types/board";
import type { UserWorkspaceSettings } from "@/lib/types/userWorkspaceSettings";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import type { Workspace } from "@/lib/types/workspace";
import { WorkspacePublicity } from "@/lib/types/workspace";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { LayoutEditor } from "./LayoutEditor";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));
vi.mock("@/components/ui/common/toaster", () => ({
	toaster: { create: vi.fn() },
}));
vi.mock("@/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api")>()),
	updateUserWorkspaceSettings: vi.fn(),
	updateWorkspacePreferences: vi.fn(),
}));
// jsdom can't read the cards' colour-mix backgrounds.
vi.mock("./ExampleCards", () => ({
	ExampleCards: ({ striped }: { striped: boolean }) => (
		<div>{striped ? "striped cards" : "plain cards"}</div>
	),
}));

const WORKSPACE = "ws-1";
const { controls } = en.settings.userPreferences;
const todo: BoardSummary = {
	id: "todo",
	name: "To do",
	description: "What comes next",
	previousBoard: null,
	boardColor: { id: "c1", name: "Blue", hexCode: "#0000ff" },
	itemCount: 42,
};

/** Changes the "server" has received, to answer one at a time. */
let requests: Array<{
	change: Partial<UserWorkspaceSettings>;
	resolve: (settings: UserWorkspaceSettings) => void;
	reject: (error: Error) => void;
}>;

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
	requests = [];
	vi.mocked(updateWorkspacePreferences).mockReset();
	vi.mocked(updateUserWorkspaceSettings).mockReset();
	vi.mocked(updateUserWorkspaceSettings).mockImplementation(
		(change) =>
			new Promise((resolve, reject) => {
				requests.push({ change, resolve, reject });
			}),
	);
});

afterEach(() => {
	cleanup();
	localStorage.clear();
});

function renderEditor(access: Workspace["access"] = "owner") {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
		},
	});
	const workspace: Workspace = {
		id: WORKSPACE,
		name: "Team",
		boardCount: 1,
		createdAt: "",
		updatedAt: "",
		numberOfMembers: 1,
		publicity: WorkspacePublicity.shared,
		access,
	};
	queryClient.setQueryData(queryKeys.userWorkspaces, [workspace]);
	queryClient.setQueryData(queryKeys.workspaceSettings(WORKSPACE), {
		preferences: DEFAULT_WORKSPACE_PREFERENCES,
	});
	queryClient.setQueryData(
		queryKeys.userWorkspaceSettings(WORKSPACE),
		DEFAULT_USER_WORKSPACE_SETTINGS,
	);
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<LayoutEditor
						boards={[todo]}
						boardsReadOnly={access !== "owner"}
						savingBoardId={null}
						onMove={() => {}}
					/>
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
}

const toggle = (name: string) =>
	screen.getByRole<HTMLInputElement>("checkbox", { name });

/** Queries and mutations tell the screen in a timeout. */
const settle = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

async function click(name: string) {
	fireEvent.click(toggle(name));
	await settle();
}

describe("the user's own view in Manage boards", () => {
	it.each([
		[controls.itemCount, "42", null],
		[controls.boardDescriptions, "What comes next", null],
		[controls.stripedBoards, "striped cards", "plain cards"],
	])(
		"shows a change to %s in the preview before it is saved",
		async (name, on, off) => {
			renderEditor();
			expect(screen.getByText(on)).toBeTruthy();

			await click(name);

			expect(screen.queryByText(on)).toBeNull();
			if (off !== null) expect(screen.getByText(off)).toBeTruthy();
			expect(requests).toHaveLength(1);

			await click(name);
			expect(screen.getByText(on)).toBeTruthy();
		},
	);

	it("switches back when the change can't be saved", async () => {
		renderEditor();
		await click(controls.stripedBoards);
		expect(screen.getByText("plain cards")).toBeTruthy();
		expect(toggle(controls.stripedBoards).checked).toBe(false);

		requests[0].reject(new Error("offline"));

		await waitFor(() =>
			expect(toggle(controls.stripedBoards).checked).toBe(true),
		);
		expect(screen.getByText("striped cards")).toBeTruthy();
	});

	it("saves only what changed, and keeps what the server answers", async () => {
		renderEditor();
		await click(controls.boardTableSwitch);
		expect(requests[0].change).toEqual({ showBoardTableSwitch: true });
		expect(vi.mocked(updateUserWorkspaceSettings).mock.calls[0][1]).toBe(
			WORKSPACE,
		);

		// Item counts were turned off on another device.
		requests[0].resolve({
			...DEFAULT_USER_WORKSPACE_SETTINGS,
			showBoardTableSwitch: true,
			showItemCount: false,
		});

		await waitFor(() => expect(screen.queryByText("42")).toBeNull());
		expect(toggle(controls.boardTableSwitch).checked).toBe(true);
	});

	it("can be changed by a reader, who can't change the workspace's layout", async () => {
		renderEditor("read");
		expect(toggle(controls.wrapColumns).disabled).toBe(true);
		for (const name of [
			controls.itemCount,
			controls.boardDescriptions,
			controls.stripedBoards,
			controls.boardTableSwitch,
		]) {
			expect(toggle(name).disabled).toBe(false);
		}

		await click(controls.itemCount);
		expect(requests[0].change).toEqual({ showItemCount: false });
		expect(updateWorkspacePreferences).not.toHaveBeenCalled();
	});
});
