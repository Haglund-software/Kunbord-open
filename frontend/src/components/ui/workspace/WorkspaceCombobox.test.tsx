// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { HubConnectionState } from "@microsoft/signalr";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceCombobox } from "@/components/ui/workspace/WorkspaceCombobox";
import { en } from "@/i18n/english";
import { SignalRContext } from "@/lib/signalr/WorkspaceHubProvider";
import type { Workspace } from "@/lib/types/workspace";
import { WORKSPACE_NAME_MAX } from "@/lib/types/workspace";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { makeWorkspace } from "@/test/fixtures/workspace";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));

const { permissions } = en.settings.workspaceAccess;
const PERMISSIONS = Object.keys(permissions) as Array<WorkspacePermission>;
const { shared, private: privateLabel } = en.publicity.badge;

const GARDEN = makeWorkspace({ id: "garden", name: "Garden" });
const sharedWorkspace = (access: WorkspacePermission) =>
	makeWorkspace({
		id: access,
		name: `Club ${access}`,
		publicity: "shared",
		access,
	});

beforeEach(() => {
	// jsdom has none, and the list of workspaces follows its button with one.
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
});

function renderCombobox(
	workspaces: Array<Workspace>,
	{
		isMobile = false,
		status,
	}: { isMobile?: boolean; status?: HubConnectionState } = {},
) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
		},
	});
	queryClient.setQueryData(queryKeys.userWorkspaces, workspaces);
	const store = createStore();
	store.set(SelectedWorkspaceIdAtom, workspaces[0].id);
	const reconnect = vi.fn(async () => {});
	render(
		<ChakraProvider value={defaultSystem}>
			<QueryClientProvider client={queryClient}>
				<JotaiProvider store={store}>
					<SignalRContext
						value={
							status
								? { status, workspaceId: workspaces[0].id, reconnect }
								: null
						}
					>
						<WorkspaceCombobox isMobile={isMobile} />
					</SignalRContext>
				</JotaiProvider>
			</QueryClientProvider>
		</ChakraProvider>,
	);
	return { reconnect };
}

const selector = () => screen.getByRole("button", { name: /^Workspace: / });

async function openList() {
	await act(async () => void fireEvent.click(selector()));
	return screen.findAllByRole("menuitem");
}

describe("the list of workspaces", () => {
	it("shows one badge with the permission, or that it is private", async () => {
		const workspaces = [GARDEN, ...PERMISSIONS.map(sharedWorkspace)];
		renderCombobox(workspaces);

		const rows = await openList();
		const words = [privateLabel, ...PERMISSIONS.map((p) => permissions[p])];
		expect(rows).toHaveLength(workspaces.length);
		for (const [index, row] of rows.entries()) {
			const badge = within(row).getByText(words[index]);
			expect(badge.querySelector("svg")).toBeTruthy();
			expect(within(row).queryByText(shared)).toBeNull();
			expect(within(row).queryByLabelText(shared)).toBeNull();
		}
	});

	it("says to screen readers that a workspace is shared", async () => {
		renderCombobox([GARDEN, sharedWorkspace("read")]);
		const labels = (await openList()).map((row) =>
			row.getAttribute("aria-label"),
		);
		expect(labels).toEqual([
			`Garden, ${privateLabel}, ${permissions.owner}`,
			`Club read, ${shared}, ${permissions.read}`,
		]);
	});

	it("jumps to the workspace whose name is typed", async () => {
		renderCombobox([GARDEN, sharedWorkspace("read"), sharedWorkspace("edit")]);
		await openList();
		const list = screen.getByRole("menu");
		for (const key of "club e") {
			await act(async () => void fireEvent.keyDown(list, { key }));
		}
		expect(
			screen
				.getAllByRole("menuitem")
				.filter((row) => row.hasAttribute("data-highlighted"))
				.map((row) => row.getAttribute("aria-label")),
		).toEqual([`Club edit, ${shared}, ${permissions.edit}`]);
	});

	it("keeps the whole of a long name", async () => {
		const name = "Website launch and everything around it 2027 plans";
		expect(name).toHaveLength(WORKSPACE_NAME_MAX);
		renderCombobox([makeWorkspace({ id: "launch", name }), GARDEN]);

		expect(within(selector()).getByText(name).title).toBe(name);
		const [row] = await openList();
		expect(within(row).getByText(name).title).toBe(name);
	});
});

describe("the closed selector", () => {
	it.each(PERMISSIONS)("has only an icon for %s", (permission) => {
		renderCombobox([sharedWorkspace(permission), GARDEN]);
		const badge = within(selector()).getByLabelText(permissions[permission]);
		expect(badge.textContent).toBe("");
		expect(badge.title).toBe(permissions[permission]);
		expect(badge.querySelector("svg")).toBeTruthy();
		expect(selector().getAttribute("aria-label")).toBe(
			`Workspace: Club ${permission}, ${shared}, ${permissions[permission]}`,
		);
	});

	it("has only an icon for a private workspace", () => {
		renderCombobox([GARDEN, sharedWorkspace("read")]);
		const badge = within(selector()).getByLabelText(privateLabel);
		expect(badge.textContent).toBe("");
	});

	it("shows that a workspace is shared until the permission is known", () => {
		renderCombobox([{ ...sharedWorkspace("read"), access: undefined }, GARDEN]);
		expect(within(selector()).getByLabelText(shared)).toBeTruthy();
	});

	it("has the same badge when there is nothing to switch to", () => {
		renderCombobox([sharedWorkspace("edit")]);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByLabelText(permissions.edit).textContent).toBe("");
	});
});

describe("the closed selector on phones", () => {
	const { connectionLost, connectionReconnecting } = en.common.nav;

	it("can reconnect, without opening the list", async () => {
		const { reconnect } = renderCombobox([sharedWorkspace("edit"), GARDEN], {
			isMobile: true,
			status: HubConnectionState.Disconnected,
		});
		expect(within(selector()).getByLabelText(permissions.edit)).toBeTruthy();

		const lost = within(selector()).getByLabelText(new RegExp(connectionLost));
		await act(async () => void fireEvent.click(lost));
		expect(reconnect).toHaveBeenCalledOnce();
		expect(screen.queryByRole("menuitem")).toBeNull();
	});

	it("has no live status for a private workspace", () => {
		renderCombobox([GARDEN, sharedWorkspace("edit")], {
			isMobile: true,
			status: HubConnectionState.Reconnecting,
		});
		expect(screen.queryByLabelText(connectionReconnecting)).toBeNull();
		expect(within(selector()).getByLabelText(privateLabel)).toBeTruthy();
	});
});
