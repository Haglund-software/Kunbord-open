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
import type { NormalizedOptions } from "ky";
import { HTTPError } from "ky";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createWorkspace,
	deleteWorkspace,
	getUserWorkspaces,
	getWorkspaceItemCounts,
	renameWorkspace,
	setWorkspaceAppearance,
} from "@/api/workspaces";
import { SettingTabs } from "@/components/settings/SettingTabs";
import { en } from "@/i18n/english";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { makeWorkspace } from "@/test/fixtures/workspace";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaces")>()),
	createWorkspace: vi.fn(),
	deleteWorkspace: vi.fn(),
	getUserWorkspaces: vi.fn(),
	getWorkspaceItemCounts: vi.fn(),
	renameWorkspace: vi.fn(),
	setWorkspaceAppearance: vi.fn(),
}));

const t = en.settings.workspace.manager;
const layout = en.settings.layout;
const unsaved = en.settings.unsavedChanges;

const CLUB = makeWorkspace({
	id: "club",
	name: "Coffee club",
	icon: "coffee",
	publicity: "shared",
	boardCount: 1,
});
const GARDEN = makeWorkspace({ id: "garden", name: "Garden", boardCount: 2 });
const LAUNCH = makeWorkspace({
	id: "launch",
	name: "Launch",
	publicity: "shared",
	access: "edit",
	boardCount: 6,
});

let queryClient: QueryClient;

beforeEach(() => {
	Element.prototype.scrollIntoView = vi.fn();
	vi.mocked(getWorkspaceItemCounts).mockResolvedValue([
		{ workspaceId: "club", itemCount: 27 },
		{ workspaceId: "garden", itemCount: 1 },
		{ workspaceId: "launch", itemCount: 81 },
	]);
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false, retryDelay: 0 } },
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	localStorage.clear();
});

function renderTab(workspaces: Array<Workspace> = [CLUB, GARDEN, LAUNCH]) {
	queryClient.setQueryData(queryKeys.userWorkspaces, workspaces);
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, "club");
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<SettingTabs initialTab="workspace" />
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
}

const button = (name: string) => screen.getByRole("button", { name });
/** Not any text with the name: the menu shows the selected workspace too. */
const card = (name: string) => {
	const article = screen
		.getByText(name, { selector: "article *" })
		.closest("article");
	if (!article) throw new Error(`No card for ${name}`);
	return article;
};
const openPage = (name: string) =>
	fireEvent.click(button(t.editCardLabel(name)));
/** The radio group changes its value a moment after the click. */
const pickLeaf = () =>
	act(async () => {
		fireEvent.click(
			screen.getByRole("radio", { name: t.appearance.iconNames.leaf }),
		);
	});
const isDisabled = (name: string) =>
	(button(name) as HTMLButtonElement).disabled;
const nameField = () => screen.getByLabelText(t.nameLabel) as HTMLInputElement;
const typeName = (name: string) =>
	fireEvent.change(nameField(), { target: { value: name } });
/** Hidden, because the test has no screen width and so gets the phone layout. */
const section = (name: string) =>
	screen.getByRole("tab", { name, hidden: true });
const pressCtrlEnter = () =>
	fireEvent.keyDown(document, { key: "Enter", ctrlKey: true });
/** Long enough for the page to show what just changed, when nothing is expected to. */
const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 50)));
/** An answer that comes when the test says so. */
function lateAnswer<T>() {
	let answer: (value: T) => void = () => {};
	const promise = new Promise<T>((resolve) => {
		answer = resolve;
	});
	return { promise, answer: (value: T) => act(async () => answer(value)) };
}

describe("the cards", () => {
	it("show who can see each workspace, the permission and what is in it", async () => {
		renderTab();
		await screen.findByText("81");

		expect(card("Coffee club").textContent).toBe(
			"Coffee clubActiveSharedOwner1 board27 items",
		);
		expect(card("Garden").textContent).toBe("GGardenPrivate2 boards1 item");
		expect(card("Launch").textContent).toBe(
			"LLaunchSharedEdit6 boards81 items",
		);
	});

	it("say so when the items can't be counted", async () => {
		vi.mocked(getWorkspaceItemCounts).mockRejectedValue(new Error("offline"));
		renderTab();
		await waitFor(() =>
			expect(within(card("Garden")).getByText("—")).toBeTruthy(),
		);
	});

	it("count the items again when another workspace turns up", async () => {
		vi.mocked(getWorkspaceItemCounts).mockResolvedValue([
			{ workspaceId: "club", itemCount: 27 },
			{ workspaceId: "garden", itemCount: 1 },
		]);
		renderTab([CLUB, GARDEN]);
		await screen.findByText("27");
		expect(getWorkspaceItemCounts).toHaveBeenCalledTimes(1);

		vi.mocked(getWorkspaceItemCounts).mockResolvedValue([
			{ workspaceId: "club", itemCount: 27 },
			{ workspaceId: "garden", itemCount: 1 },
			{ workspaceId: "launch", itemCount: 81 },
		]);
		act(() => {
			queryClient.setQueryData(queryKeys.userWorkspaces, [
				CLUB,
				GARDEN,
				LAUNCH,
			]);
		});
		expect(await screen.findByText("81")).toBeTruthy();
		expect(getWorkspaceItemCounts).toHaveBeenCalledTimes(2);
	});

	it("don't keep counting when the server leaves a workspace out", async () => {
		// Not at once: the page has to see that it is counting, or a loop would go unnoticed.
		vi.mocked(getWorkspaceItemCounts).mockImplementation(async () => {
			await new Promise((resolve) => setTimeout(resolve, 5));
			return [{ workspaceId: "club", itemCount: 27 }];
		});
		renderTab([CLUB, GARDEN]);
		await waitFor(() =>
			expect(within(card("Garden")).getByText("—")).toBeTruthy(),
		);
		// Once for the page, and once more for the workspace that was left out.
		await settle();
		expect(getWorkspaceItemCounts).toHaveBeenCalledTimes(2);
	});

	it("only open for the workspaces you own", () => {
		renderTab();
		expect(within(card("Garden")).queryByRole("button")).toBeTruthy();
		expect(within(card("Launch")).queryByRole("button")).toBeNull();
		expect(screen.getByText(t.ownedByOthersHint)).toBeTruthy();
	});

	it("don't mention other owners when you own them all", () => {
		renderTab([CLUB, GARDEN]);
		expect(screen.queryByText(t.ownedByOthersHint)).toBeNull();
	});
});

describe("a workspace's page", () => {
	it("moves the focus to its heading, and back to the card", () => {
		renderTab();
		openPage("Garden");
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { name: "Garden" }),
		);
		expect(screen.queryByRole("article")).toBeNull();

		fireEvent.click(button(t.backToGrid));
		expect(document.activeElement).toBe(button(t.editCardLabel("Garden")));
	});

	it("replaces the way back to all settings with its own", () => {
		renderTab();
		expect(screen.getByText(layout.allSettings)).toBeTruthy();
		openPage("Garden");
		expect(screen.queryByText(layout.allSettings)).toBeNull();
	});

	it("closes when Workspaces is clicked in the menu, which keeps the focus", () => {
		renderTab();
		openPage("Garden");
		const tab = section(layout.workspaces);
		tab.focus();
		fireEvent.click(tab);
		expect(button(t.editCardLabel("Coffee club"))).toBeTruthy();
		expect(document.activeElement).toBe(tab);
	});

	it("closes when the workspace is gone", async () => {
		renderTab();
		openPage("Garden");
		act(() => {
			queryClient.setQueryData(queryKeys.userWorkspaces, [CLUB, LAUNCH]);
		});
		await waitFor(() => expect(card("Coffee club")).toBeTruthy());
		expect(screen.getByText(layout.allSettings)).toBeTruthy();
	});

	it("saves only the name", async () => {
		vi.mocked(renameWorkspace).mockResolvedValue({ ...GARDEN, name: "Park" });
		renderTab();
		openPage("Garden");
		expect(isDisabled(t.saveNameBtn)).toBe(true);

		const input = screen.getByLabelText(t.nameLabel);
		fireEvent.change(input, { target: { value: "  " } });
		expect(isDisabled(t.saveNameBtn)).toBe(true);
		fireEvent.change(input, { target: { value: " Park " } });
		fireEvent.click(button(t.saveNameBtn));

		expect(await screen.findByRole("heading", { name: "Park" })).toBeTruthy();
		expect(renameWorkspace).toHaveBeenCalledWith("garden", "Park");
		expect(setWorkspaceAppearance).not.toHaveBeenCalled();
		await waitFor(() => expect(isDisabled(t.saveNameBtn)).toBe(true));
		expect((input as HTMLInputElement).value).toBe("Park");
	});

	it("says so at the field when you already use the name", async () => {
		vi.mocked(renameWorkspace).mockRejectedValue(
			new HTTPError(
				new Response(null, { status: 409 }),
				new Request("http://localhost/"),
				{} as NormalizedOptions,
			),
		);
		renderTab();
		openPage("Garden");
		const input = screen.getByLabelText(t.nameLabel);
		fireEvent.change(input, { target: { value: "Coffee club" } });
		fireEvent.click(button(t.saveNameBtn));

		expect(
			await screen.findByText(en.boardTemplates.setup.nameTaken),
		).toBeTruthy();
		expect(input.getAttribute("aria-invalid")).toBe("true");

		fireEvent.change(input, { target: { value: "Coffee club 2" } });
		expect(screen.queryByText(en.boardTemplates.setup.nameTaken)).toBeNull();
	});

	it("saves only the icon and colour, and keeps a name that isn't saved", async () => {
		vi.mocked(setWorkspaceAppearance).mockResolvedValue({
			...GARDEN,
			icon: "leaf",
		});
		renderTab();
		openPage("Garden");
		const input = screen.getByLabelText(t.nameLabel);
		fireEvent.change(input, { target: { value: "Park" } });
		expect(isDisabled(t.saveAppearanceBtn)).toBe(true);

		await pickLeaf();
		fireEvent.click(button(t.saveAppearanceBtn));

		await waitFor(() =>
			expect(setWorkspaceAppearance).toHaveBeenCalledWith("garden", {
				icon: "leaf",
				colorId: null,
			}),
		);
		await waitFor(() => expect(isDisabled(t.saveAppearanceBtn)).toBe(true));
		expect(renameWorkspace).not.toHaveBeenCalled();
		expect((input as HTMLInputElement).value).toBe("Park");
	});

	it("keeps the choice when saving fails, so it can be tried again", async () => {
		vi.mocked(setWorkspaceAppearance).mockRejectedValue(new Error("offline"));
		renderTab();
		openPage("Garden");
		await pickLeaf();
		fireEvent.click(button(t.saveAppearanceBtn));

		await waitFor(() => expect(setWorkspaceAppearance).toHaveBeenCalled());
		await waitFor(() => expect(isDisabled(t.saveAppearanceBtn)).toBe(false));
		const leaf = screen.getByRole("radio", {
			name: t.appearance.iconNames.leaf,
		});
		expect((leaf as HTMLInputElement).checked).toBe(true);
	});

	it("goes back to the other workspaces after a deletion", async () => {
		vi.mocked(deleteWorkspace).mockResolvedValue(undefined);
		renderTab();
		openPage("Garden");
		fireEvent.click(button(t.deleteBtn));
		const dialog = await screen.findByRole("alertdialog");
		fireEvent.change(within(dialog).getByRole("textbox"), {
			target: { value: t.confirmWord },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: t.deleteBtn }));

		await waitFor(() => expect(screen.queryByText("Garden")).toBeNull());
		expect(deleteWorkspace).toHaveBeenCalledWith("garden");
		expect(button(t.editCardLabel("Coffee club"))).toBeTruthy();
		expect(document.activeElement?.textContent).toContain(t.heading);
	});

	it("says why the only workspace you own can't be deleted", () => {
		renderTab([GARDEN, LAUNCH]);
		openPage("Garden");
		expect(isDisabled(t.deleteBtn)).toBe(true);
		expect(screen.getByText(t.onlyWorkspaceHint)).toBeTruthy();
	});
});

describe("unsaved changes on a workspace's page", () => {
	const question = () => screen.queryByRole("alertdialog");

	it("are only dropped after a question", async () => {
		renderTab();
		openPage("Garden");
		typeName("Park");

		fireEvent.click(button(t.backToGrid));
		expect(await screen.findByText(unsaved.title)).toBeTruthy();
		fireEvent.click(button(unsaved.stayBtn));
		await waitFor(() => expect(question()).toBeNull());
		expect(nameField().value).toBe("Park");

		fireEvent.click(button(t.backToGrid));
		fireEvent.click(
			await screen.findByRole("button", { name: unsaved.discardBtn }),
		);
		expect(await screen.findByText("Coffee club")).toBeTruthy();
		await waitFor(() => expect(question()).toBeNull());
		expect(document.activeElement).toBe(button(t.editCardLabel("Garden")));

		openPage("Garden");
		expect(nameField().value).toBe("Garden");
	});

	it("are asked about when the menu would close the page", async () => {
		renderTab();
		openPage("Garden");
		await pickLeaf();

		await act(async () => {
			fireEvent.click(section(layout.preferences));
		});
		expect(await screen.findByText(unsaved.title)).toBeTruthy();
		expect(section(layout.workspaces).getAttribute("aria-selected")).toBe(
			"true",
		);

		fireEvent.click(button(unsaved.discardBtn));
		await waitFor(() =>
			expect(section(layout.preferences).getAttribute("aria-selected")).toBe(
				"true",
			),
		);
		await waitFor(() => expect(question()).toBeNull());
	});

	it("aren't asked about when there are none", async () => {
		renderTab();
		openPage("Garden");
		typeName("Park");
		typeName("Garden ");
		fireEvent.click(button(t.backToGrid));
		await waitFor(() => expect(card("Coffee club")).toBeTruthy());
		expect(question()).toBeNull();
	});

	it("aren't asked about while they are being saved", async () => {
		const rename = lateAnswer<Workspace>();
		vi.mocked(renameWorkspace).mockReturnValue(rename.promise);
		renderTab();
		openPage("Garden");
		typeName("Park");
		const save = button(t.saveNameBtn) as HTMLButtonElement;
		fireEvent.click(save);
		await waitFor(() => expect(save.disabled).toBe(true));
		await act(async () => {});

		fireEvent.click(button(t.backToGrid));
		expect(card("Garden")).toBeTruthy();
		expect(question()).toBeNull();
		await rename.answer({ ...GARDEN, name: "Park" });
		expect(await screen.findByText("Park")).toBeTruthy();
	});

	it("survive a refresh that fails", async () => {
		renderTab();
		openPage("Garden");
		typeName("Park");
		vi.mocked(getUserWorkspaces).mockRejectedValue(new Error("offline"));
		await act(() =>
			queryClient.refetchQueries({ queryKey: queryKeys.userWorkspaces }),
		);
		expect(queryClient.getQueryState(queryKeys.userWorkspaces)?.status).toBe(
			"error",
		);
		await settle();
		expect(nameField().value).toBe("Park");
	});
});

describe("answers and key presses that overlap", () => {
	it.each(["name", "icon"])(
		"don't bring back what was there before, with the %s answered last",
		async (last) => {
			const appearance = lateAnswer<Workspace>();
			const rename = lateAnswer<Workspace>();
			vi.mocked(setWorkspaceAppearance).mockReturnValue(appearance.promise);
			vi.mocked(renameWorkspace).mockReturnValue(rename.promise);
			renderTab();
			openPage("Garden");
			await pickLeaf();
			fireEvent.click(button(t.saveAppearanceBtn));
			typeName("Park");
			fireEvent.click(button(t.saveNameBtn));

			// Neither answer knows about the other change.
			const answers = [
				() => rename.answer({ ...GARDEN, name: "Park", icon: null }),
				() => appearance.answer({ ...GARDEN, icon: "leaf", colorId: null }),
			];
			if (last === "name") answers.reverse();
			for (const answer of answers) await answer();

			expect(await screen.findByRole("heading", { name: "Park" })).toBeTruthy();
			expect(
				queryClient
					.getQueryData<Array<Workspace>>(queryKeys.userWorkspaces)
					?.find((workspace) => workspace.id === "garden"),
			).toMatchObject({ name: "Park", icon: "leaf" });
		},
	);

	it("create only one workspace", async () => {
		vi.mocked(createWorkspace).mockReturnValue(new Promise(() => {}));
		renderTab();
		fireEvent.click(button(t.newWorkspace));
		const dialog = await screen.findByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText(t.nameLabel), {
			target: { value: "Park" },
		});
		const create = within(dialog).getByRole("button", { name: t.createBtn });
		pressCtrlEnter();
		await waitFor(() =>
			expect((create as HTMLButtonElement).disabled).toBe(true),
		);
		pressCtrlEnter();
		await act(async () => {});
		expect(createWorkspace).toHaveBeenCalledTimes(1);
	});

	it("delete a workspace only once", async () => {
		vi.mocked(deleteWorkspace).mockReturnValue(new Promise(() => {}));
		renderTab();
		openPage("Garden");
		fireEvent.click(button(t.deleteBtn));
		const dialog = await screen.findByRole("alertdialog");
		fireEvent.change(within(dialog).getByRole("textbox"), {
			target: { value: t.confirmWord },
		});
		const confirm = within(dialog).getByRole("button", { name: t.deleteBtn });
		pressCtrlEnter();
		await waitFor(() =>
			expect((confirm as HTMLButtonElement).disabled).toBe(true),
		);
		pressCtrlEnter();
		await act(async () => {});
		expect(deleteWorkspace).toHaveBeenCalledTimes(1);
	});
});
