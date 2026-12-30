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

const switchOf = (label: string) =>
	screen.findByRole<HTMLInputElement>("checkbox", { name: label });

let queryClient: QueryClient;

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
	});

	it("lets the owner choose roles for everyone but themselves", async () => {
		signInAs(ADA);
		vi.mocked(getAllUsers).mockResolvedValue(WITH_ADMIN);
		vi.mocked(getInstancePermissions).mockResolvedValue(
			permissionsFor("Owner"),
		);
		renderTab();

		expect(
			(await rowOf("Bo")).getByRole("combobox", {
				name: t.roleSelectAriaLabel("Bo"),
			}),
		).toBeTruthy();
		expect((await rowOf("Cy")).getByRole("combobox")).toBeTruthy();
		expect((await rowOf("Ada")).queryByRole("combobox")).toBeNull();
		// Nothing to save until another role is picked.
		const save = screen.getByRole<HTMLButtonElement>("button", {
			name: t.saveRoleAriaLabel("Bo"),
		});
		expect(save.disabled).toBe(true);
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
