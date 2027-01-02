// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/api/auth";
import { getWorkspaceSettings } from "@/api/workspaceSettings";
import {
	getUserWorkspaces,
	getWorkspaceAccessList,
	updateWorkspaceAccess,
} from "@/api/workspaces";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import { applyWorkspaceHubEvent } from "@/lib/signalr/workspaceHubEvents";
import type {
	WorkspaceAccess,
	WorkspacePermission,
} from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries/keys";
import { makeWorkspace } from "@/test/fixtures/workspace";
import { WorkspaceAccessSection } from "./WorkspaceAccessTab";

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaces")>()),
	getUserWorkspaces: vi.fn(),
	getWorkspaceAccessList: vi.fn(),
	updateWorkspaceAccess: vi.fn(),
}));

vi.mock("@/api/workspaceSettings", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaceSettings")>()),
	getWorkspaceSettings: vi.fn(),
}));

vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

const t = en.settings.workspaceAccess;
const WORKSPACE_ID = "ws-a";

const member = (
	name: string,
	permission: WorkspacePermission,
): WorkspaceAccess => ({
	id: `access-${name}`,
	userId: `user-${name}`,
	workspaceId: WORKSPACE_ID,
	username: name,
	permission,
	avatarColor: null,
});

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
/** What the API has stored. */
let server: Array<WorkspaceAccess>;

function saveOnServer(userId: string, permission: WorkspacePermission) {
	server = server.map((row) =>
		row.userId === userId ? { ...row, permission } : row,
	);
	// As the server answers: without the name.
	return { ...member("", permission), userId };
}

function renderAs(name: string) {
	queryClient.setQueryData<Session>(queryKeys.session, {
		signedIn: true,
		userId: `user-${name}`,
		maskedEmail: "a****@example.com",
		emailConfirmed: true,
		role: "Member",
		aiEnabled: true,
		canUseAi: false,
		canCreateWorkspaces: true,
	});
	store.set(SelectedWorkspaceIdAtom, WORKSPACE_ID);
	render(
		<QueryClientProvider client={queryClient}>
			<JotaiProvider store={store}>
				<ChakraProvider value={defaultSystem}>
					<WorkspaceAccessSection />
				</ChakraProvider>
			</JotaiProvider>
		</QueryClientProvider>,
	);
}

const selectOf = (name: string) =>
	screen.findByRole<HTMLButtonElement>("combobox", {
		name: t.permissionSelectAriaLabel(name),
	});

async function openPermissions(name: string) {
	const trigger = await selectOf(name);
	fireEvent.click(trigger);
	await waitFor(() =>
		expect(trigger.getAttribute("aria-expanded")).toBe("true"),
	);
	const list = document.getElementById(
		trigger.getAttribute("aria-controls") ?? "",
	);
	if (!list) throw new Error(`${name} has no list of permissions`);
	return within(list);
}

async function pick(name: string, permission: WorkspacePermission) {
	const list = await openPermissions(name);
	fireEvent.click(
		list.getByRole("option", { name: t.permissions[permission] }),
	);
}

beforeEach(() => {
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
	vi.resetAllMocks();
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	store = createStore();
	server = [
		member("Ada", "owner"),
		member("Bo", "read"),
		member("Cy", "edit"),
		member("Di", "admin"),
	];
	vi.mocked(getWorkspaceAccessList).mockImplementation(async () => server);
	vi.mocked(getUserWorkspaces).mockResolvedValue([
		makeWorkspace({ id: WORKSPACE_ID, name: "Alpha", publicity: "shared" }),
	]);
	vi.mocked(getWorkspaceSettings).mockRejectedValue(new Error("not needed"));
	vi.mocked(updateWorkspaceAccess).mockImplementation(
		async (_workspaceId, userId, permission) =>
			saveOnServer(userId, permission),
	);
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
	localStorage.clear();
	vi.unstubAllGlobals();
});

describe("WorkspaceAccessSection", () => {
	it("saves a permission as soon as it is picked", async () => {
		renderAs("Ada");

		await pick("Bo", "edit");

		await waitFor(() =>
			expect(updateWorkspaceAccess).toHaveBeenCalledExactlyOnceWith(
				WORKSPACE_ID,
				"user-Bo",
				"edit",
			),
		);
		await waitFor(() =>
			expect(successToast).toHaveBeenCalledWith(t.toasts.updated),
		);
		const trigger = await selectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.permissions.edit);
	});

	it("shows the picked permission while it is saved, and leaves the other rows open", async () => {
		const saves: Array<() => void> = [];
		vi.mocked(updateWorkspaceAccess).mockImplementation(
			(_workspaceId, userId, permission) =>
				new Promise((resolve) => {
					saves.push(() => resolve(saveOnServer(userId, permission)));
				}),
		);
		renderAs("Ada");

		await pick("Bo", "edit");
		const bo = await selectOf("Bo");
		await waitFor(() => expect(bo.getAttribute("aria-busy")).toBe("true"));
		expect(bo.textContent).toBe(t.permissions.edit);

		const cy = await selectOf("Cy");
		expect(cy.getAttribute("aria-busy")).toBe("false");
		await pick("Cy", "delete");
		await waitFor(() => expect(cy.getAttribute("aria-busy")).toBe("true"));
		// The second save doesn't take over the first one's row.
		expect(bo.getAttribute("aria-busy")).toBe("true");
		expect(bo.textContent).toBe(t.permissions.edit);

		for (const save of saves) save();
		await waitFor(() => {
			expect(bo.getAttribute("aria-busy")).toBe("false");
			expect(cy.getAttribute("aria-busy")).toBe("false");
		});
		expect(bo.textContent).toBe(t.permissions.edit);
		expect(cy.textContent).toBe(t.permissions.delete);
	});

	it("keeps the keyboard focus while it saves, and takes no second pick", async () => {
		let save = () => {};
		vi.mocked(updateWorkspaceAccess).mockImplementation(
			(_workspaceId, userId, permission) =>
				new Promise((resolve) => {
					save = () => resolve(saveOnServer(userId, permission));
				}),
		);
		renderAs("Ada");

		await pick("Bo", "edit");
		const trigger = await selectOf("Bo");
		await waitFor(() => expect(trigger.getAttribute("aria-busy")).toBe("true"));
		await waitFor(() => expect(document.activeElement).toBe(trigger));
		fireEvent.click(trigger);
		// Opens, so a click on Bo's would have opened it by now too.
		await openPermissions("Cy");
		expect(trigger.getAttribute("aria-expanded")).toBe("false");

		save();
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(updateWorkspaceAccess).toHaveBeenCalledOnce();
	});

	it("goes back to the saved permission when saving fails", async () => {
		vi.mocked(updateWorkspaceAccess).mockRejectedValue(new Error("down"));
		renderAs("Ada");

		await pick("Bo", "admin");

		await waitFor(() => expect(errorToast).toHaveBeenCalled());
		const trigger = await selectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.permissions.read);
		expect(successToast).not.toHaveBeenCalled();
	});

	it("saves nothing when the same permission is picked, or for a key on the closed select", async () => {
		renderAs("Ada");

		await pick("Bo", "read");
		const trigger = await selectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-expanded")).toBe("false"),
		);

		trigger.focus();
		for (const key of ["ArrowRight", "End", "a"]) {
			fireEvent.keyDown(trigger, { key });
		}
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(trigger.textContent).toBe(t.permissions.read);
		expect(updateWorkspaceAccess).not.toHaveBeenCalled();
	});

	it("shows a change someone else made when SignalR tells of it", async () => {
		renderAs("Ada");
		const trigger = await selectOf("Bo");
		expect(trigger.textContent).toBe(t.permissions.read);

		saveOnServer("user-Bo", "admin");
		applyWorkspaceHubEvent(queryClient, store, "UserUpdatedWorkspaceAccess", [
			WORKSPACE_ID,
		]);

		await waitFor(() => expect(trigger.textContent).toBe(t.permissions.admin));
	});

	it("lets an admin change everyone but the owner and admins, and not to admin", async () => {
		renderAs("Di");

		const labels = (await openPermissions("Bo"))
			.getAllByRole("option")
			.map((option) => option.textContent);
		expect(labels).toEqual([
			t.permissions.read,
			t.permissions.edit,
			t.permissions.delete,
		]);
		for (const name of ["Ada", "Di"]) {
			expect(
				screen.queryByRole("combobox", {
					name: t.permissionSelectAriaLabel(name),
				}),
			).toBeNull();
		}
	});
});
