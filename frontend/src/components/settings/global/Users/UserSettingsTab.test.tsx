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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstanceRole, Session } from "@/api/auth";
import { getSession } from "@/api/auth";
import {
	getInstancePermissions,
	setInstanceRole,
	updateInstancePermissions,
} from "@/api/instance";
import { getAllUsers } from "@/api/users";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import type { InstancePermissions } from "@/lib/types/instance";
import type { InstanceUser } from "@/lib/types/userInfo";
import { queryKeys } from "@/queries/keys";
import { UserSettingsTab } from "./UserSettingsTab";

vi.mock("@/api/users", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/users")>()),
	getAllUsers: vi.fn(),
}));

vi.mock("@/api/auth", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/auth")>()),
	getSession: vi.fn(),
}));

vi.mock("@/api/instance", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/instance")>()),
	getInstancePermissions: vi.fn(),
	setInstanceRole: vi.fn(),
	updateInstancePermissions: vi.fn(),
}));

vi.mock("@/components/ui/common/toaster", () => ({
	errorToast: vi.fn(),
	successToast: vi.fn(),
}));

const t = en.settings.users;

const USERS: Array<InstanceUser> = [
	{ id: "user-ada", username: "Ada", avatarColor: null, role: "Owner" },
	{ id: "user-bo", username: "Bo", avatarColor: null, role: "Member" },
];

const WITH_ADMIN: Array<InstanceUser> = [
	...USERS,
	{ id: "user-cy", username: "Cy", avatarColor: null, role: "Admin" },
];

/** As the server answers the given viewer: the Owner may change everyone else, an Admin only Users. */
const permissionsFor = (viewer: InstanceRole): Array<InstancePermissions> =>
	WITH_ADMIN.map(({ id, role }) => ({
		userId: id,
		canUseAi: role === "Owner",
		canCreateWorkspaces: true,
		canChange: viewer === "Owner" ? role !== "Owner" : role === "Member",
	}));

function signInAs(user: InstanceUser, { aiEnabled = true } = {}) {
	const session: Session = {
		signedIn: true,
		userId: user.id,
		maskedEmail: "a****@example.com",
		emailConfirmed: true,
		role: user.role,
		aiEnabled,
		canUseAi: true,
		canCreateWorkspaces: true,
	};
	vi.mocked(getSession).mockResolvedValue(session);
	queryClient.setQueryData(queryKeys.session, session);
}

const [ADA, BO, CY] = WITH_ADMIN as [InstanceUser, InstanceUser, InstanceUser];

const roleSelectOf = (name: string) =>
	screen.findByRole<HTMLButtonElement>("combobox", {
		name: t.roleSelectAriaLabel(name),
	});

async function openRoles(name: string) {
	const trigger = await roleSelectOf(name);
	fireEvent.click(trigger);
	await waitFor(() =>
		expect(trigger.getAttribute("aria-expanded")).toBe("true"),
	);
	const list = document.getElementById(
		trigger.getAttribute("aria-controls") ?? "",
	);
	if (!list) throw new Error(`${name} has no list of roles`);
	return within(list);
}

const switchOf = (label: string) =>
	screen.findByRole<HTMLInputElement>("checkbox", { name: label });

let queryClient: QueryClient;
/** What the API has stored. */
let server: Array<InstanceUser>;

/** The Owner's page, on a server that keeps a saved role. */
function renderAsOwner() {
	signInAs(ADA);
	vi.mocked(getAllUsers).mockImplementation(async () => server);
	vi.mocked(getInstancePermissions).mockResolvedValue(permissionsFor("Owner"));
	renderTab();
}

function renderTab() {
	render(
		<QueryClientProvider client={queryClient}>
			<ChakraProvider value={defaultSystem}>
				<UserSettingsTab />
			</ChakraProvider>
		</QueryClientProvider>,
	);
}

const rowOf = async (name: string) => {
	const row = (await screen.findByText(name)).closest("tr");
	if (!row) throw new Error(`${name} is not in the table`);
	return within(row);
};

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
	server = WITH_ADMIN;
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	vi.resetAllMocks();
	signInAs(BO);
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
	vi.unstubAllGlobals();
});

describe("UserSettingsTab", () => {
	it("shows each user's role, and marks the signed-in user", async () => {
		vi.mocked(getAllUsers).mockResolvedValue(USERS);
		renderTab();

		const ada = await rowOf("Ada");
		expect(ada.getByText(t.roles.Owner)).toBeTruthy();
		expect(ada.queryByText(en.settings.workspaceAccess.you)).toBeNull();

		const bo = await rowOf("Bo");
		expect(bo.getByText(t.roles.Member)).toBeTruthy();
		expect(bo.getByText(en.settings.workspaceAccess.you)).toBeTruthy();
	});

	it("shows a loader until the list arrives", () => {
		vi.mocked(getAllUsers).mockReturnValue(new Promise(() => {}));
		renderTab();

		expect(screen.getByText(t.loading)).toBeTruthy();
		expect(screen.queryByRole("table")).toBeNull();
	});

	it("offers to try again when the list cannot be loaded", async () => {
		vi.mocked(getAllUsers).mockRejectedValueOnce(new Error("down"));
		vi.mocked(getAllUsers).mockResolvedValueOnce(USERS);
		renderTab();

		expect(await screen.findByText(t.loadFailed)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: t.tryAgain }));

		expect(await screen.findByText("Ada")).toBeTruthy();
		expect(screen.queryByText(t.loadFailed)).toBeNull();
	});

	it("keeps the list on screen when a refresh fails", async () => {
		queryClient.setQueryData(queryKeys.allUsers, USERS);
		vi.mocked(getAllUsers).mockRejectedValue(new Error("down"));
		renderTab();

		await queryClient.refetchQueries({ queryKey: queryKeys.allUsers });

		expect(queryClient.getQueryState(queryKeys.allUsers)?.status).toBe("error");
		expect(screen.getByText("Ada")).toBeTruthy();
		expect(screen.queryByText(t.loadFailed)).toBeNull();
	});

	it("shows a user the list only, without asking for permissions", async () => {
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		renderTab();

		expect((await rowOf("Cy")).getByText(t.roles.Admin)).toBeTruthy();
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(screen.queryByRole("combobox")).toBeNull();
		expect(getInstancePermissions).not.toHaveBeenCalled();
	});

	it("lets an admin change users, but not admins, the owner or roles", async () => {
		signInAs(CY);
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Admin"),
		);
		renderTab();

		expect((await switchOf(t.aiAriaLabel("Bo"))).disabled).toBe(false);
		expect((await switchOf(t.aiAriaLabel("Cy"))).disabled).toBe(true);
		expect((await switchOf(t.aiAriaLabel("Ada"))).disabled).toBe(true);
		expect((await switchOf(t.createWorkspacesAriaLabel("Bo"))).disabled).toBe(
			false,
		);
		expect(screen.queryByRole("combobox")).toBeNull();
	});

	it("saves a switch at once and shows what the server saved", async () => {
		signInAs(ADA);
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Owner"),
		);
		vi.mocked(updateInstancePermissions).mockResolvedValue({
			userId: BO.id,
			canUseAi: true,
			canCreateWorkspaces: true,
			canChange: true,
		});
		renderTab();

		const ai = await switchOf(t.aiAriaLabel("Bo"));
		expect(ai.checked).toBe(false);
		fireEvent.click(ai);

		await waitFor(() =>
			expect(vi.mocked(updateInstancePermissions).mock.calls[0]?.[0]).toEqual({
				userId: BO.id,
				canUseAi: true,
			}),
		);
		await waitFor(() => {
			expect(ai.checked).toBe(true);
			expect(ai.disabled).toBe(false);
		});
		expect(successToast).toHaveBeenCalledExactlyOnceWith(t.permissionUpdated);
	});

	it("puts a switch back when saving fails, and loads the list again", async () => {
		signInAs(ADA);
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Owner"),
		);
		let fail = (_error: Error) => {};
		vi.mocked(updateInstancePermissions).mockReturnValue(
			new Promise((_resolve, reject) => {
				fail = reject;
			}),
		);
		renderTab();

		const ai = await switchOf(t.aiAriaLabel("Bo"));
		fireEvent.click(ai);
		// Shown at once, and locked while it is saved.
		await waitFor(() => expect(ai.disabled).toBe(true));
		expect(ai.checked).toBe(true);
		fail(new Error("down"));

		await waitFor(() =>
			expect(getInstancePermissions).toHaveBeenCalledTimes(2),
		);
		await waitFor(() => {
			expect(ai.disabled).toBe(false);
			expect(ai.checked).toBe(false);
		});
		expect(errorToast).toHaveBeenCalledOnce();
		expect(successToast).not.toHaveBeenCalled();
	});

	it("lets the owner choose roles for everyone but themselves", async () => {
		renderAsOwner();

		expect((await roleSelectOf("Bo")).textContent).toBe(t.roles.Member);
		expect((await roleSelectOf("Cy")).textContent).toBe(t.roles.Admin);
		expect((await rowOf("Ada")).queryByRole("combobox")).toBeNull();
	});

	it("shows each role as its badge, in the list too", async () => {
		renderAsOwner();

		const options = (await openRoles("Bo")).getAllByRole("option");
		expect(options.map((option) => option.textContent)).toEqual([
			t.roles.Member,
			t.roles.Admin,
		]);
		// What a role means is on its badge.
		expect(
			within(await roleSelectOf("Bo")).getByTitle(t.roleDescriptions.Member),
		).toBeTruthy();
		expect(
			within(options[1] as HTMLElement).getByTitle(t.roleDescriptions.Admin),
		).toBeTruthy();
	});

	it("saves a role as soon as it is picked", async () => {
		let save = () => {};
		vi.mocked(setInstanceRole).mockReturnValue(
			new Promise((resolve) => {
				save = () => {
					server = server.map((user) =>
						user.id === BO.id ? { ...user, role: "Admin" } : user,
					);
					resolve();
				};
			}),
		);
		renderAsOwner();

		const roles = await openRoles("Bo");
		fireEvent.click(roles.getByRole("option", { name: t.roles.Admin }));

		const trigger = await roleSelectOf("Bo");
		// Shown at once, and locked while it is saved.
		await waitFor(() => expect(trigger.getAttribute("aria-busy")).toBe("true"));
		expect(trigger.textContent).toBe(t.roles.Admin);
		expect(vi.mocked(setInstanceRole).mock.calls.map(([body]) => body)).toEqual(
			[{ userId: BO.id, role: "Admin" }],
		);
		expect(successToast).not.toHaveBeenCalled();
		save();

		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.roles.Admin);
		expect(successToast).toHaveBeenCalledExactlyOnceWith(t.roleUpdated);
	});

	it("keeps a saved role when the users can't be refetched", async () => {
		renderAsOwner();

		const roles = await openRoles("Bo");
		vi.mocked(getAllUsers).mockRejectedValue(new Error("down"));
		fireEvent.click(roles.getByRole("option", { name: t.roles.Admin }));

		await waitFor(() =>
			expect(successToast).toHaveBeenCalledExactlyOnceWith(t.roleUpdated),
		);
		await waitFor(() => expect(getAllUsers).toHaveBeenCalledTimes(2));
		const trigger = await roleSelectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.roles.Admin);
	});

	it("goes back to the saved role when saving fails", async () => {
		vi.mocked(setInstanceRole).mockRejectedValue(new Error("down"));
		renderAsOwner();

		const roles = await openRoles("Bo");
		fireEvent.click(roles.getByRole("option", { name: t.roles.Admin }));

		await waitFor(() => expect(getAllUsers).toHaveBeenCalledTimes(2));
		const trigger = await roleSelectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-busy")).toBe("false"),
		);
		expect(trigger.textContent).toBe(t.roles.Member);
		expect(errorToast).toHaveBeenCalledOnce();
		expect(successToast).not.toHaveBeenCalled();
	});

	it("saves nothing when the same role is picked, or for a key on the closed select", async () => {
		renderAsOwner();

		const roles = await openRoles("Bo");
		fireEvent.click(roles.getByRole("option", { name: t.roles.Member }));
		const trigger = await roleSelectOf("Bo");
		await waitFor(() =>
			expect(trigger.getAttribute("aria-expanded")).toBe("false"),
		);

		trigger.focus();
		for (const key of ["ArrowRight", "End", "a"]) {
			fireEvent.keyDown(trigger, { key });
		}
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(trigger.textContent).toBe(t.roles.Member);
		expect(setInstanceRole).not.toHaveBeenCalled();
	});

	it("says that the AI switches wait while AI is off for everyone", async () => {
		signInAs(ADA, { aiEnabled: false });
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Owner"),
		);
		renderTab();

		expect(await screen.findByText(t.permissionsAiOff)).toBeTruthy();
	});

	it("keeps the list and offers to try again when the permissions cannot be loaded", async () => {
		signInAs(ADA);
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockRejectedValueOnce(new Error("down"));
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Owner"),
		);
		renderTab();

		expect(await screen.findByText(t.permissionsLoadFailed)).toBeTruthy();
		expect(screen.getByText("Bo")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: t.tryAgain }));

		expect(await switchOf(t.aiAriaLabel("Bo"))).toBeTruthy();
		expect(screen.queryByText(t.permissionsLoadFailed)).toBeNull();
	});
});
